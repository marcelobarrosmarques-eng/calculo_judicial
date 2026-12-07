/*
 * Motor de cálculo — Atualização de Valores Judiciais.
 * Independente da interface: recebe dados oficiais (tabelas/séries/regras),
 * parâmetros do cálculo e o valor; devolve resultado + memória de cálculo,
 * ou a lista exata de dados ausentes (sem total).
 *
 * Metodologia (notas das tabelas SICOM e Manual de Cálculos, cap. 4):
 *   B  = Valor × coeficiente do mês de origem            -> ajuste a 2 casas (truncar)
 *   J1 = B × soma dos juros mensais até 12/2021           -> truncar
 *   S  = (B + J1) × SELIC acumulada (correção + juros)    -> truncar (aplicada uma única vez)
 *   J2 = B × soma da taxa legal a partir de 10/2025       -> truncar
 *   Total = B + J1 + S + J2
 * Juros simples: exclui o mês de início e inclui o mês da conta (item 4.1.3, nota 5).
 * Meses cobertos pela SELIC nunca recebem juros adicionais (sem duplicidade).
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./decimal.js'));
  else raiz.SicomMotor = fabrica(raiz.Dec);
})(typeof self !== 'undefined' ? self : this, function (Dec) {
  'use strict';

  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  // ---------- Competências (AAAA-MM) ----------
  const Mes = {
    valido: (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m),
    proximo(m) { let [a, b] = m.split('-').map(Number); b++; if (b > 12) { b = 1; a++; } return a + '-' + String(b).padStart(2, '0'); },
    anterior(m) { let [a, b] = m.split('-').map(Number); b--; if (b < 1) { b = 12; a--; } return a + '-' + String(b).padStart(2, '0'); },
    curto(m) { const [a, b] = m.split('-'); return b + '/' + a; },
    extenso(m) { const [a, b] = m.split('-'); return MESES[Number(b) - 1] + ' de ' + a; },
    max: (a, b) => (a > b ? a : b),
    min: (a, b) => (a < b ? a : b),
    /** Meses em (inicio, fim] — exclui o início e inclui o fim. */
    intervalo(inicio, fim) { const r = []; let m = Mes.proximo(inicio); while (m <= fim) { r.push(m); m = Mes.proximo(m); } return r; },
    deTexto(t) { // "05/2019" -> "2019-05"
      const x = String(t).trim().match(/^(\d{1,2})\/(\d{4})$/); if (!x) return null;
      const m = x[2] + '-' + x[1].padStart(2, '0'); return Mes.valido(m) ? m : null;
    }
  };

  function chavesOrdenadas(obj) { return Object.keys(obj || {}).sort(); }

  class Faltantes {
    constructor() { this.itens = []; }
    add(t) { if (!this.itens.includes(t)) this.itens.push(t); }
    get vazio() { return this.itens.length === 0; }
  }

  function refManual(dados, item) {
    const ed = dados && dados.manual ? dados.manual.edicao : 'edição não informada';
    return 'Manual de Cálculos da Justiça Federal (' + ed + ')' + (item ? ', ' + item : '');
  }

  function fonteTabela(t) {
    return 'Tabela SICOM "' + t.titulo + '" (' + (t.referencia || '') + '), válida para ' + Mes.curto(t.validaPara) +
      (t.fonte && t.fonte.arquivo ? ' — arquivo ' + t.fonte.arquivo : '') + (t.importadoEm ? ', importada em ' + t.importadoEm.slice(0, 10) : '');
  }

  // ---------- Coeficiente e SELIC da tabela ----------
  function coeficiente(tabela, regra, origem, falt) {
    const v = tabela.coeficientes[origem];
    if (v) return { valor: Dec.de(v), texto: v };
    const meses = chavesOrdenadas(tabela.coeficientes);
    const ultimo = meses[meses.length - 1];
    if (regra && regra.coeficienteUmApos && origem > ultimo && origem <= tabela.validaPara) {
      return { valor: Dec.um, texto: '1,0000000000', nota: regra.coeficienteUmApos };
    }
    falt.add('Coeficiente de ' + Mes.curto(origem) + ' na tabela "' + tabela.titulo + '" (válida para ' + Mes.curto(tabela.validaPara) + '; cobertura ' + Mes.curto(meses[0]) + ' a ' + Mes.curto(ultimo) + ')');
    return null;
  }

  /**
   * Retorna { pct: Dec, mes, ate, texto, calculo } ou null quando a SELIC não se aplica à parcela.
   * A grade traz a SELIC acumulada (soma simples) de cada mês até o fim da tabela. Para um mês final
   * anterior, subtrai-se a parte posterior a ele:
   *   'integral'   (Fazenda/previdenciário/desapropriação): S(mês inicial) − S(mês seguinte ao final)
   *   'umPorCento' (indébito, convenção da Receita): S(mês inicial) − S(mês final) + 1% no mês final
   */
  function selicDaParcela(tabela, regra, origem, fim, falt) {
    const s = selicAteFimDaTabela(tabela, regra, origem, falt);
    if (!s || fim === tabela.validaPara) return s;
    const rs = regra.selic;
    if (s.mes > fim) return null;
    const grade = tabela.selic.valores;
    const conv = rs.mesFinal || (rs.parcelasAte ? 'integral' : 'umPorCento');
    let pct, calculo;
    if (conv === 'umPorCento') {
      const sub = grade[fim];
      if (!sub) { falt.add('Taxa SELIC acumulada de ' + Mes.curto(fim) + ' na tabela "' + tabela.titulo + '"'); return null; }
      pct = s.pct.menos(sub).mais('1');
      calculo = s.texto + '% − ' + sub + '% (de ' + Mes.curto(fim) + ' em diante) + 1% (mês final)';
    } else {
      const prox = Mes.proximo(fim);
      const sub = grade[prox];
      if (sub) { pct = s.pct.menos(sub); calculo = s.texto + '% − ' + sub + '% (de ' + Mes.curto(prox) + ' em diante)'; }
      else { pct = s.pct; calculo = null; }
    }
    if (pct.cmp('0') <= 0) return null;
    const ultimo = chavesOrdenadas(grade).slice(-1)[0];
    return { pct, texto: pct.br(), mes: s.mes, ate: Mes.min(fim, ultimo), calculo };
  }

  function selicAteFimDaTabela(tabela, regra, origem, falt) {
    const rs = regra && regra.selic;
    if (!rs) return null;
    if (rs.parcelasAte && origem > rs.parcelasAte) return null;
    if (rs.apenasAPartir && origem < rs.parcelasDe) return null;
    const grade = tabela.selic && tabela.selic.valores;
    const meses = chavesOrdenadas(grade);
    if (!meses.length) { falt.add('Taxa SELIC acumulada para parcelas a partir de ' + Mes.curto(rs.parcelasDe) + ' — a tabela "' + tabela.titulo + '" não traz a SELIC'); return null; }
    const mes = origem < rs.parcelasDe ? meses[0] : Mes.proximo(origem);
    const v = grade[mes];
    if (!v) { falt.add('Taxa SELIC acumulada de ' + Mes.curto(mes) + ' (mês seguinte à parcela de ' + Mes.curto(origem) + ') na tabela "' + tabela.titulo + '"'); return null; }
    return { pct: Dec.de(v), texto: v, mes, ate: meses[meses.length - 1], calculo: null };
  }

  // ---------- Juros ----------
  /**
   * Monta os percentuais mensais de juros por período, sem incluir meses cobertos pela SELIC.
   * Retorna { periodos: [{ id, rotulo, meses:[{mes,pct}], soma, base }], excluidosSelic: [meses] }.
   */
  function montarJuros(dados, regra, params, origem, fim, selicAplicada, falt) {
    const rj = regra.juros || {};
    const pj = params.juros || {};
    const inicio = Mes.max(pj.termoInicial, origem);
    const todos = Mes.intervalo(inicio, fim);
    const out = { periodos: [], excluidosSelic: [], inicio };
    for (const per of rj.periodos || []) {
      const meses = todos.filter((m) => (!per.de || m >= per.de) && (!per.ate || m <= per.ate));
      if (per.fonte === 'selic') { if (selicAplicada) { out.excluidosSelic.push(...meses); continue; } else continue; }
      const item = { id: per.id, rotulo: per.rotulo, item: per.item, meses: [], soma: Dec.zero, base: per.base || 'principal' };
      if (!meses.length) continue;
      if (per.fonte === 'titulo') {
        const t = pj.titulo || {};
        if (t.tipo === 'fixo') {
          let taxa; try { taxa = Dec.de(t.taxaMensal); } catch (e) { taxa = null; }
          if (!taxa || taxa.negativo()) { falt.add('Taxa mensal de juros definida no título judicial (' + per.rotulo + ')'); continue; }
          item.rotulo = per.rotulo + ' — ' + taxa.br() + '% ao mês, conforme título';
          for (const m of meses) item.meses.push({ mes: m, pct: taxa });
        } else if (t.tipo === 'serie') {
          lerSerie(dados, t.serie, meses, item, falt);
        } else {
          falt.add('Regime de juros definido no título judicial para ' + Mes.curto(meses[0]) + ' a ' + Mes.curto(meses[meses.length - 1]));
          continue;
        }
      } else if (per.fonte === 'serie') {
        lerSerie(dados, per.serie, meses, item, falt);
      }
      item.somaIntegral = item.meses.reduce((a, x) => a.mais(x.pct), Dec.zero);
      // Percentual acumulado do período truncado a 2 casas, como no Manual
      // (ex.: poupança 02–12/2021 soma 2,4567% → 2,45%; taxa legal 10/2025–06/2026 soma 7,0395% → 7,03%).
      const casas = rj.casasPercentual === undefined ? 2 : rj.casasPercentual;
      item.soma = casas === null ? item.somaIntegral : item.somaIntegral.truncar(casas);
      out.periodos.push(item);
    }
    return out;
  }

  function lerSerie(dados, id, meses, item, falt) {
    const s = dados.series && dados.series[id];
    const nome = s ? s.titulo : (SERIES_CONHECIDAS[id] || id);
    for (const m of meses) {
      const v = s && s.valores && s.valores[m];
      if (v === undefined || v === null || v === '') falt.add(nome + ' aplicável em ' + Mes.curto(m) + ' (competência ' + Mes.curto(Mes.anterior(m)) + ')');
      else item.meses.push({ mes: m, pct: Dec.de(v) });
    }
    if (s) item.fonte = s.fonte && s.fonte.descricao ? s.fonte.descricao : s.titulo;
  }

  const SERIES_CONHECIDAS = {
    taxaLegalINPC: 'Taxa legal (SELIC menos INPC)',
    taxaLegalIPCA15: 'Taxa legal (SELIC menos IPCA-15)',
    jurosPoupanca: 'Juros da caderneta de poupança',
    jurosRequisicoes: 'Juros de requisições de pagamento após o período constitucional'
  };

  // ---------- Validação de parâmetros ----------
  function validarParametros(dados, params) {
    const erros = [];
    if (!params) return ['Parâmetros do cálculo ausentes.'];
    if (params.fatorFixo) {
      try { Dec.de(params.fatorFixo); } catch (e) { erros.push('Fator fixo inválido.'); }
      if (!Mes.valido(params.competenciaOrigem) || !Mes.valido(params.competenciaFinal)) erros.push('Demonstração com fator fixo exige mês de origem e mês final.');
      return erros;
    }
    if (!params.tabela) erros.push('Tipo de crédito (tabela) não definido.');
    else if (!dados.tabelas || !dados.tabelas[params.tabela]) erros.push('Tabela "' + params.tabela + '" não está entre os dados oficiais publicados.');
    if (!Mes.valido(params.competenciaOrigem)) erros.push('Mês de origem não definido ou inválido.');
    if (params.competenciaFinal && params.competenciaFinal !== 'auto' && !Mes.valido(params.competenciaFinal)) erros.push('Mês final inválido.');
    if (params.juros && params.juros.aplicar) {
      if (!Mes.valido(params.juros.termoInicial)) erros.push('Juros: termo inicial (mês) não definido ou inválido.');
    }
    if (params.requisicao && params.requisicao.fase === 'pos') {
      const r = params.requisicao;
      if (!['precatorio', 'rpv'].includes(r.tipo)) erros.push('Requisição: informe se é precatório ou RPV.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dataApresentacao || '')) erros.push('Requisição: informe a data de apresentação/autuação.');
    }
    return erros;
  }

  // ---------- Cálculo principal ----------
  /**
   * @param dados   pacote de dados oficiais (window.SICOM_DADOS)
   * @param params  { tabela, competenciaOrigem, competenciaFinal:'auto'|AAAA-MM, juros:{aplicar,termoInicial,titulo}, requisicao, fatorFixo }
   * @param valor   texto digitado/colado ou Dec
   */
  function calcular(dados, params, valor) {
    const lido = valor instanceof Dec ? { ok: true, valor: valor.truncar(2) } : Dec.lerMoeda(valor);
    if (!lido.ok) return { ok: false, tipo: 'entrada', erros: [lido.erro] };
    const V = lido.valor;
    const erros = validarParametros(dados, params);
    if (erros.length) return { ok: false, tipo: 'parametros', erros };

    if (params.fatorFixo) return calcularFatorFixo(params, V);
    if (params.requisicao && params.requisicao.fase === 'pos') return calcularRequisicaoPos(dados, params, V);

    const falt = new Faltantes();
    const tabela = dados.tabelas[params.tabela];
    const regra = (dados.regras && dados.regras[params.tabela]) || {};
    const passos = []; const fontes = []; const avisos = [];
    const origem = params.competenciaOrigem;
    const fim = (!params.competenciaFinal || params.competenciaFinal === 'auto') ? tabela.validaPara : params.competenciaFinal;
    const arred = regra.arredondamento || 'truncar';

    if (fim > tabela.validaPara) falt.add('Tabela "' + tabela.titulo + '" válida para ' + Mes.curto(fim) + ' — a mais recente publicada vai até ' + Mes.curto(tabela.validaPara));
    if (origem > fim) return { ok: false, tipo: 'parametros', erros: ['O mês de origem (' + Mes.curto(origem) + ') é posterior ao mês da atualização (' + Mes.curto(fim) + ').'] };
    const fimAnterior = fim < tabela.validaPara;

    fontes.push(fonteTabela(tabela));
    fontes.push(refManual(dados, regra.item || tabela.referencia));

    // 1) Correção monetária pela tabela
    let c = coeficiente(tabela, regra, origem, falt);
    if (c && fimAnterior) {
      // Mês final anterior à validade da tabela: fator = coeficiente da origem ÷ coeficiente do mês final.
      const cf = coeficiente(tabela, regra, fim, falt);
      if (cf) {
        const fator = c.valor.dividir(cf.valor, 20).arredondar(10);
        c = { valor: fator, texto: fator.br(10, false) + ' (= ' + c.texto + ' ÷ ' + cf.texto + ', coeficientes de ' + Mes.curto(origem) + ' e ' + Mes.curto(fim) + ')', nota: c.nota };
        avisos.push('Mês final (' + Mes.curto(fim) + ') anterior ao da tabela vigente (' + Mes.curto(tabela.validaPara) + '): o fator de correção foi obtido pela divisão dos coeficientes, arredondado a 10 casas. Pode diferir em centavos da tabela publicada para aquele mês.');
      } else c = null;
    }
    let B = null;
    if (c) {
      const bruto = V.vezes(c.valor);
      B = bruto.ajustar(2, arred);
      passos.push({ rotulo: 'Correção monetária pela tabela', operacao: V.br(2) + ' × ' + c.texto + (fimAnterior ? '' : ' (coeficiente de ' + Mes.curto(origem) + ')') + ' = ' + bruto.br() + ' → ' + (arred === 'arredondar' ? 'arredondado' : 'truncado') + ' a centavos', valor: B, fonte: tabela.titulo });
      if (c.nota) avisos.push(c.nota);
      if (regra.deflacaoPreservaNominal && origem >= regra.deflacaoPreservaNominal && B.cmp(V) < 0) {
        passos.push({ rotulo: 'Deflação: prevalece o valor nominal', operacao: 'Valor corrigido (' + B.br(2) + ') menor que o original; mantido ' + V.br(2), valor: V, fonte: refManual(dados, 'item 4.1.2.2') });
        B = V;
      }
    }

    // 2) SELIC (índice único: correção + juros) — aplicada uma única vez
    const sel = selicDaParcela(tabela, regra, origem, fim, falt);

    // 3) Juros de mora (somente quando habilitados e definidos)
    let juros = null;
    if (params.juros && params.juros.aplicar) {
      if (regra.juros && regra.juros.aplicavel === false) {
        return { ok: false, tipo: 'parametros', erros: [regra.juros.motivo || 'Juros adicionais não se aplicam a este tipo de crédito.'] };
      }
      if (regra.juros && regra.juros.pendente) falt.add(regra.juros.pendente);
      else if (!regra.juros || !regra.juros.periodos) falt.add('Regras de juros para a tabela "' + tabela.titulo + '" (não definidas no pacote de dados)');
      else juros = montarJuros(dados, regra, params, origem, fim, !!sel, falt);
    }

    if (!falt.vazio || !B) {
      return { ok: false, tipo: 'dados', faltantes: falt.itens, passos, fontes, mensagem: 'Faltam dados oficiais ou do título para concluir este cálculo. O total não foi emitido.' };
    }

    let J1 = Dec.zero, J2 = Dec.zero, S = Dec.zero;
    const jurosAntes = juros ? juros.periodos.filter((p) => p.base === 'antesSelic') : [];
    const jurosDepois = juros ? juros.periodos.filter((p) => p.base !== 'antesSelic') : [];
    for (const p of jurosAntes) {
      const v = B.vezes(p.soma.porCem()).ajustar(2, arred);
      J1 = J1.mais(v);
      passos.push(passoJuros(p, B, v, arred));
    }
    if (sel) {
      const baseS = B.mais(J1);
      S = baseS.vezes(sel.pct.porCem()).ajustar(2, arred);
      passos.push({
        rotulo: 'SELIC — correção monetária e juros (índice único, aplicado uma vez)',
        operacao: baseS.br(2) + ' × ' + sel.texto + '% (SELIC acumulada de ' + Mes.curto(sel.mes) + ' a ' + Mes.curto(sel.ate) + (sel.calculo ? ': ' + sel.calculo : '') + ') → truncado a centavos',
        valor: S, fonte: (tabela.selic.titulo || 'Taxa SELIC acumulada') + ' — ' + tabela.titulo + (regra.selic.item ? '; ' + refManual(dados, regra.selic.item) : '')
      });
    }
    if (juros && juros.excluidosSelic.length) {
      avisos.push('Juros não aplicados de ' + Mes.curto(juros.excluidosSelic[0]) + ' a ' + Mes.curto(juros.excluidosSelic[juros.excluidosSelic.length - 1]) + ': período já remunerado pela SELIC (sem duplicidade).');
    }
    for (const p of jurosDepois) {
      const v = B.vezes(p.soma.porCem()).ajustar(2, arred);
      J2 = J2.mais(v);
      passos.push(passoJuros(p, B, v, arred));
    }
    if (juros && juros.periodos.length === 0) avisos.push('Não há meses de juros a aplicar entre o termo inicial e o mês da atualização (fora do período coberto pela SELIC).');
    if (juros) juros.periodos.forEach((p) => { if (p.fonte) fontes.push(p.fonte); if (p.item) fontes.push(refManual(dados, p.item)); });

    const total = B.mais(J1).mais(S).mais(J2);
    passos.push({ rotulo: 'Valor atualizado', operacao: [B.br(2), J1.eZero() ? null : J1.br(2), S.eZero() ? null : S.br(2), J2.eZero() ? null : J2.br(2)].filter(Boolean).join(' + ') + ' = ' + total.br(2), valor: total, total: true });

    return {
      ok: true, simulacao: true,
      valorOriginal: V, valorAtualizado: total, acrescimo: total.menos(V),
      competenciaOrigem: origem, competenciaFinal: fim,
      componentes: { principalCorrigido: B, jurosAte2021: J1, selic: S, jurosPosteriores: J2 },
      passos, fontes: [...new Set(fontes)], avisos,
      manual: dados.manual || null, tabela: { id: tabela.id, titulo: tabela.titulo, validaPara: tabela.validaPara }
    };
  }

  function passoJuros(p, B, v, arred) {
    const meses = p.meses;
    const per = meses.length ? Mes.curto(meses[0].mes) + ' a ' + Mes.curto(meses[meses.length - 1].mes) : '—';
    return {
      rotulo: p.rotulo, detalhe: meses.map((x) => Mes.curto(x.mes) + ': ' + x.pct.br() + '%'),
      operacao: B.br(2) + ' × ' + p.soma.br() + '%' + (p.somaIntegral && p.somaIntegral.cmp(p.soma) !== 0 ? ' (soma ' + p.somaIntegral.normalizar().br() + '% truncada a ' + p.soma.s + ' casas)' : '') + ' (juros simples, ' + meses.length + (meses.length === 1 ? ' mês' : ' meses') + ': ' + per + ') → ' + (arred === 'arredondar' ? 'arredondado' : 'truncado') + ' a centavos',
      valor: v, fonte: p.fonte
    };
  }

  function calcularFatorFixo(params, V) {
    const f = Dec.de(params.fatorFixo);
    const bruto = V.vezes(f);
    const total = bruto.ajustar(2, params.arredondamento || 'truncar');
    return {
      ok: true, simulacao: true, demonstracao: true,
      valorOriginal: V, valorAtualizado: total, acrescimo: total.menos(V),
      competenciaOrigem: params.competenciaOrigem, competenciaFinal: params.competenciaFinal,
      componentes: { principalCorrigido: total, jurosAte2021: Dec.zero, selic: Dec.zero, jurosPosteriores: Dec.zero },
      passos: [{ rotulo: 'Atualização por fator acumulado (demonstração histórica)', operacao: V.br(2) + ' × ' + f.br() + ' = ' + bruto.br() + ' → truncado a centavos', valor: total, fonte: params.fonteFator || 'Fator informado no perfil' },
        { rotulo: 'Valor atualizado', operacao: total.br(2), valor: total, total: true }],
      fontes: [params.fonteFator || 'Fator informado no perfil'], avisos: ['Demonstração histórica: não usa as tabelas vigentes.'],
      manual: null, tabela: null
    };
  }

  // ---------- Requisição de pagamento: fase posterior à expedição (cap. 5) ----------
  function fimPeriodoConstitucional(r) {
    const [a, m, d] = r.dataApresentacao.split('-').map(Number);
    if (r.tipo === 'precatorio') {
      // Apresentado até 2 de abril: pagamento até o fim do exercício seguinte.
      const ate2abr = m < 4 || (m === 4 && d <= 2);
      return (ate2abr ? a + 1 : a + 2) + '-12';
    }
    // RPV: 60 dias a partir da apresentação/autuação.
    const dt = new Date(Date.UTC(a, m - 1, d)); dt.setUTCDate(dt.getUTCDate() + 60);
    return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0');
  }

  function calcularRequisicaoPos(dados, params, V) {
    const falt = new Faltantes(); const passos = []; const avisos = []; const fontes = [];
    const r = params.requisicao;
    const tab = dados.tabelas && dados.tabelas.requisicoes;
    const regra = (dados.regras && dados.regras.requisicoes) || {};
    const origem = params.competenciaOrigem; // mês da data-base da conta requisitada
    fontes.push(refManual(dados, 'capítulo 5 (requisições de pagamento)'));
    if (!tab) {
      falt.add('Tabela de atualização de requisições de pagamento (índice fixado em Resolução do CJF para o período posterior à expedição) — não importada');
      return { ok: false, tipo: 'dados', faltantes: falt.itens, passos, fontes, mensagem: 'Faltam dados oficiais para a fase posterior à expedição. O total não foi emitido.' };
    }
    const fim = tab.validaPara;
    fontes.push(fonteTabela(tab));
    const c = coeficiente(tab, regra, origem, falt);
    const graca = fimPeriodoConstitucional(r);
    let juros = null;
    if (fim > graca) {
      const item = { rotulo: 'Juros após o período constitucional', meses: [], soma: Dec.zero };
      lerSerie(dados, 'jurosRequisicoes', Mes.intervalo(graca, fim), item, falt);
      item.soma = item.meses.reduce((a, x) => a.mais(x.pct), Dec.zero);
      juros = item;
    }
    if (!falt.vazio || !c) return { ok: false, tipo: 'dados', faltantes: falt.itens, passos, fontes, mensagem: 'Faltam dados oficiais para a fase posterior à expedição. O total não foi emitido.' };
    const B = V.vezes(c.valor).truncar(2);
    passos.push({ rotulo: 'Atualização da requisição (fase posterior à expedição)', operacao: V.br(2) + ' × ' + c.texto + ' → truncado', valor: B, fonte: tab.titulo });
    avisos.push('Sem juros no período constitucional (até ' + Mes.curto(graca) + ').');
    let J = Dec.zero;
    if (juros) { J = B.vezes(juros.soma.porCem()).truncar(2); passos.push(passoJuros(juros, B, J, 'truncar')); }
    const total = B.mais(J);
    passos.push({ rotulo: 'Valor atualizado', operacao: B.br(2) + (J.eZero() ? '' : ' + ' + J.br(2)) + ' = ' + total.br(2), valor: total, total: true });
    return { ok: true, simulacao: true, valorOriginal: V, valorAtualizado: total, acrescimo: total.menos(V), competenciaOrigem: origem, competenciaFinal: fim, passos, fontes, avisos, manual: dados.manual, tabela: { id: tab.id, titulo: tab.titulo, validaPara: tab.validaPara } };
  }

  // ---------- Descrição em linguagem simples (resumo acima do botão) ----------
  function descrever(dados, params) {
    if (params.fatorFixo) {
      return { tipoCredito: params.rotulo || 'Demonstração histórica', origem: Mes.extenso(params.competenciaOrigem), final: Mes.extenso(params.competenciaFinal),
        juros: 'Fator acumulado informado (' + params.fatorFixo + '), sem juros separados.', demonstracao: true };
    }
    const t = dados.tabelas && dados.tabelas[params.tabela];
    const regra = (dados.regras && dados.regras[params.tabela]) || {};
    const fim = t ? ((!params.competenciaFinal || params.competenciaFinal === 'auto') ? t.validaPara : params.competenciaFinal) : null;
    let juros;
    if (params.requisicao && params.requisicao.fase === 'pos') {
      juros = 'Requisição já expedida: atualização pelo índice da Resolução do CJF; sem juros no período constitucional.';
    } else {
      const partes = [];
      if (regra.selic && Mes.valido(params.competenciaOrigem) && (!regra.selic.parcelasAte || params.competenciaOrigem <= regra.selic.parcelasAte)) partes.push(regra.selic.descricao || 'Inclui a SELIC, que já reúne correção e juros no período previsto (aplicada uma única vez).');
      if (params.juros && params.juros.aplicar) {
        const tt = params.juros.titulo || {};
        partes.push('Juros de mora a partir de ' + (Mes.valido(params.juros.termoInicial) ? Mes.extenso(params.juros.termoInicial) : '(termo inicial não informado)') +
          (tt.tipo === 'fixo' ? ', ' + tt.taxaMensal + '% ao mês até 12/2021 conforme o título' : '') + (regra.juros && regra.juros.descricao ? '; ' + regra.juros.descricao : '') + '.');
      } else {
        partes.push(regra.semJurosDescricao || 'Juros de mora separados não incluídos.');
      }
      juros = partes.join(' ');
    }
    return {
      tipoCredito: params.rotulo || (t ? t.titulo : params.tabela),
      origem: Mes.valido(params.competenciaOrigem) ? Mes.extenso(params.competenciaOrigem) : '—',
      final: !fim ? '—' : (fim === t.validaPara ? Mes.extenso(fim) + ' (mês mais recente com todos os dados publicados)'
        : Mes.extenso(fim) + ' (escolhido; a tabela vigente vai até ' + Mes.extenso(t.validaPara) + ')'),
      finalPadrao: t ? t.validaPara : null,
      juros,
      fase: params.requisicao ? (params.requisicao.fase === 'pos' ? 'Requisição de pagamento: após a expedição' : 'Requisição de pagamento: antes da expedição') : null
    };
  }

  /** Verifica se um perfil pode ser publicado: parâmetros válidos e todos os dados disponíveis. */
  function validarPerfil(dados, perfil) {
    const r = calcular(dados, perfil.parametros, '1.000,00');
    const avisos = [];
    if (perfil.manual && dados.manual && perfil.manual.edicao !== dados.manual.edicao && !perfil.parametros.fatorFixo) {
      avisos.push('Perfil registrado para o Manual "' + perfil.manual.edicao + '", mas os dados publicados são da edição "' + dados.manual.edicao + '". Revalide o perfil.');
    }
    if (r.ok) return { ok: avisos.length === 0, avisos, motivos: [] };
    return { ok: false, avisos, motivos: r.erros || r.faltantes || [] };
  }

  return { calcular, descrever, validarPerfil, validarParametros, fimPeriodoConstitucional, Mes, versao: '1.0.0' };
});
