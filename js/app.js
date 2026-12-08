/* Interface da calculadora. Toda a regra de cálculo está em js/motor.js. */
(function () {
  'use strict';
  const { Mes } = SicomMotor;
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  const FINALIDADES = [
    { id: 'condenacao', titulo: 'Condenação em geral', desc: 'Valores devidos em ações condenatórias.', tipos: ['servidores', 'fazenda', 'nao_fazenda'] },
    { id: 'previdenciario', titulo: 'Benefício previdenciário', desc: 'Aposentadoria, pensão, auxílio e outros benefícios.', tipos: ['previdenciario'] },
    { id: 'tributario', titulo: 'Restituição de tributos', desc: 'Devolução de tributo pago indevidamente.', tipos: ['indebito'] },
    { id: 'desapropriacao', titulo: 'Desapropriação', desc: 'Indenização por desapropriação.', tipos: ['desapropriacoes'] },
    { id: 'requisicao', titulo: 'Requisição de pagamento', desc: 'Precatório ou RPV, antes ou depois da expedição.', tipos: ['servidores', 'fazenda', 'previdenciario', 'indebito', 'desapropriacoes'] }
  ];
  const TIPOS = {
    servidores: { titulo: 'Servidores e empregados públicos', desc: 'Remuneração e vantagens; devedor Fazenda Pública.' },
    fazenda: { titulo: 'Condenação da Fazenda Pública', desc: 'União, autarquias e fundações públicas federais.' },
    nao_fazenda: { titulo: 'Devedor que não é Fazenda Pública', desc: 'Empresas públicas, conselhos profissionais, particulares.' },
    previdenciario: { titulo: 'Benefício previdenciário', desc: 'Parcelas de benefícios do INSS.' },
    indebito: { titulo: 'Repetição de indébito tributário', desc: 'Restituição de tributos federais.' },
    desapropriacoes: { titulo: 'Desapropriações', desc: 'Indenização por desapropriação.' }
  };

  const carga = SicomDados.carregar();
  const D = carga.dados;
  const perfis = carga.perfis || [];
  let params = null;     // parâmetros do cálculo atual
  let perfilAtual = null;

  // ---------- utilidades de interface ----------
  function mostrar(el, sim) { el.classList.toggle('oculto', !sim); }
  function lista(arr) { return '<ul>' + arr.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>'; }
  function dataHora() { return new Date().toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }); }
  function encher(selMes, selAno, anoIni, anoFim) {
    selMes.innerHTML = '<option value="">Mês</option>' + MESES.map((m, i) => '<option value="' + String(i + 1).padStart(2, '0') + '">' + m + '</option>').join('');
    let h = '<option value="">Ano</option>'; for (let a = anoFim; a >= anoIni; a--) h += '<option>' + a + '</option>';
    selAno.innerHTML = h;
  }
  function lerMes(selMes, selAno) { return selMes.value && selAno.value ? selAno.value + '-' + selMes.value : null; }
  function definirMes(selMes, selAno, m) { if (!Mes.valido(m)) return; const [a, b] = m.split('-'); selAno.value = a; selMes.value = b; }

  // ---------- aviso sobre os dados ----------
  function renderVersao() {
    if (!D) { $('#aviso-dados').innerHTML = '<div class="aviso erro"><h2>Dados oficiais indisponíveis</h2>O arquivo de dados validados não foi encontrado. Os cálculos estão suspensos.</div>'; return false; }
    const m = D.manual || {};
    $('#versao-dados').textContent = 'Base: Manual de Cálculos da Justiça Federal, edição ' + (m.edicao || '—') + (m.norma ? ' (' + m.norma + ')' : '') +
      '; tabelas do SICOM; dados oficiais versão ' + D.versao + ', publicados em ' + new Date(D.publicadoEm).toLocaleDateString('pt-BR') + '. Funciona sem internet depois de carregado.';
    if (carga.origem === 'local') $('#aviso-dados').innerHTML = '<div class="aviso">Este navegador está usando uma versão de dados publicada localmente pela Administração (' + esc(D.versao) + ').</div>';
    return true;
  }

  // ---------- perfis ----------
  function renderPerfis() {
    const ul = $('#lista-perfis');
    ul.innerHTML = perfis.map((p) => {
      const v = D ? SicomMotor.validarPerfil(D, p) : { ok: false, motivos: [] };
      return '<li class="' + (v.ok ? '' : 'indisponivel') + '"><div><a href="?perfil=' + encodeURIComponent(p.id) + '"><strong>' + esc(p.titulo) + '</strong></a><br><span class="discreto">' + esc(p.descricao || '') +
        ' Manual ' + esc(p.manual.edicao) + (p.manual.item !== '—' ? ', cap. ' + esc(p.manual.capitulo) + ', item ' + esc(p.manual.item) : '') + '.</span></div>' +
        (v.ok ? '' : '<span class="etiqueta alerta" title="' + esc(v.motivos.concat(v.avisos).join(' | ')) + '">Aguardando dados oficiais</span>') + '</li>';
    }).join('');
  }

  // ---------- assistente ----------
  const form = $('#assistente');
  function radios(container, nome, itens, marcado) {
    const leg = container.querySelector('legend').outerHTML;
    container.innerHTML = leg + itens.map((it) => '<div class="escolha"><input type="radio" name="' + nome + '" id="' + nome + '-' + it.id + '" value="' + it.id + '"' + (it.id === marcado ? ' checked' : '') + (it.desabilitado ? ' disabled' : '') + '><label for="' + nome + '-' + it.id + '"><strong>' + esc(it.titulo) + '</strong><span>' + esc(it.desc) + '</span></label></div>').join('');
  }
  const valorRadio = (nome) => { const r = form.querySelector('input[name="' + nome + '"]:checked'); return r ? r.value : null; };

  function montarAssistente(pre) {
    pre = pre || {};
    radios($('#f-finalidade'), 'finalidade', FINALIDADES, pre.finalidade);
    if (pre.finalidade) atualizarTipos(pre); else ['#f-tipo', '#f-fase', '#f-origem', '#f-juros', '#b-continuar'].forEach((s) => mostrar($(s), false));
  }

  function atualizarTipos(pre) {
    pre = pre || {};
    const fin = FINALIDADES.find((f) => f.id === valorRadio('finalidade'));
    if (!fin) return;
    const tipos = fin.tipos.filter((t) => D.tabelas[t]).map((t) => Object.assign({ id: t }, TIPOS[t]));
    const marcado = pre.tabela && tipos.some((t) => t.id === pre.tabela) ? pre.tabela : (tipos.length === 1 ? tipos[0].id : null);
    radios($('#f-tipo'), 'tipo', tipos, marcado);
    mostrar($('#f-tipo'), true);
    mostrar($('#f-fase'), fin.id === 'requisicao');
    if (pre.requisicao) {
      form.querySelector('#fase-' + pre.requisicao.fase).checked = true;
      if (pre.requisicao.tipo) $('#req-tipo').value = pre.requisicao.tipo;
      if (pre.requisicao.dataApresentacao) $('#req-data').value = pre.requisicao.dataApresentacao;
    }
    atualizarFase();
    atualizarTabela(pre);
  }

  // Fase da requisição: dados da apresentação e, se faltarem as regras ou os índices, aviso antes do preenchimento.
  function ehPos() { return valorRadio('finalidade') === 'requisicao' && valorRadio('fase') === 'pos'; }
  function atualizarFase() {
    const pos = ehPos();
    mostrar($('#dados-pos'), pos);
    mostrar($('#info-pos'), pos);
    mostrar($('#pos-indisponivel'), pos && !(D.regras && D.regras.requisicoes && SicomMotor.fimPadraoRequisicao(D, valorRadio('tipo') || 'fazenda')));
  }

  function atualizarTabela(pre) {
    pre = pre || {};
    const t = valorRadio('tipo');
    // Sem o tipo de crédito, o restante não aparece: diz isso ao usuário em vez de deixar a tela sem botão.
    mostrar($('#falta-tipo'), !t && !!valorRadio('finalidade'));
    if (!t) { ['#f-origem', '#f-juros', '#b-continuar'].forEach((s) => mostrar($(s), false)); return; }
    const tab = D.tabelas[t];
    const regra = (D.regras && D.regras[t]) || {};
    const cob = tab.cobertura.coeficientes;
    const anoFim = Number(tab.validaPara.slice(0, 4));
    const omAnt = lerMes($('#origem-mes'), $('#origem-ano'));
    encher($('#origem-mes'), $('#origem-ano'), Number(cob[0].slice(0, 4)), anoFim);
    encher($('#termo-mes'), $('#termo-ano'), Number(cob[0].slice(0, 4)), anoFim);
    definirMes($('#origem-mes'), $('#origem-ano'), pre.competenciaOrigem || omAnt);
    // Mês final: padrão é sempre o mês da última atualização da tabela (na requisição já expedida,
    // o mês mais recente com IPCA e SELIC publicados).
    const pos = ehPos();
    const padrao = pos ? (SicomMotor.fimPadraoRequisicao(D, t) || tab.validaPara) : tab.validaPara;
    encher($('#final-mes'), $('#final-ano'), Number(cob[0].slice(0, 4)), Math.max(anoFim, Number(padrao.slice(0, 4))));
    const fimPre = Mes.valido(pre.competenciaFinal) && pre.competenciaFinal <= padrao ? pre.competenciaFinal : padrao;
    definirMes($('#final-mes'), $('#final-ano'), fimPre);
    $('#final-mes').dataset.padrao = padrao;
    $('#rot-origem').textContent = pos ? '3. Data-base da conta requisitada' : '3. Mês de origem do valor';
    $('#ajuda-origem').textContent = pos ? 'Mês a que se refere o valor requisitado (data-base do cálculo que acompanha o precatório ou a RPV).' : 'Mês a que o valor se refere (parcela, pagamento ou data-base da conta).';
    $('#rot-final').textContent = pos ? 'Mês do pagamento (atualizar até)' : 'Atualizar até (mês final)';
    $('#ajuda-final').textContent = pos ? 'Padrão: ' + Mes.extenso(padrao) + ', mês mais recente com o IPCA e a SELIC publicados. Escolha um mês anterior, se precisar.'
      : 'Padrão: ' + Mes.extenso(padrao) + ', mês da última atualização da tabela. Escolha um mês anterior, se precisar.';
    mostrar($('#f-origem'), true);
    mostrar($('#f-final'), true);
    mostrar($('#f-juros'), !pos);
    atualizarFase();
    $('#txt-sem-juros').textContent = regra.selic ? 'Correção monetária pela tabela e a SELIC no período previsto.' : 'Somente correção monetária pela tabela.';
    const indisp = regra.juros && (regra.juros.aplicavel === false || regra.juros.pendente);
    $('#juros-sim').disabled = !!indisp;
    if (indisp) $('#juros-nao').checked = true;
    $('#juros-indisponivel').textContent = indisp ? (regra.juros.motivo || ('Indisponível: ' + regra.juros.pendente + '.')) : '';
    mostrar($('#juros-indisponivel'), !!indisp);
    const pj = pre.juros;
    if (pj && pj.aplicar && !indisp) {
      $('#juros-sim').checked = true;
      definirMes($('#termo-mes'), $('#termo-ano'), pj.termoInicial);
      if (pj.titulo) { $('#regime-titulo').value = pj.titulo.tipo || 'fixo'; if (pj.titulo.taxaMensal) $('#taxa-titulo').value = pj.titulo.taxaMensal; }
    }
    const fazendaria = regra.juros && regra.juros.periodos && regra.juros.periodos.some((p) => p.id === 'ate2021');
    $('#leg-regime').textContent = fazendaria ? 'Juros até 12/2021, conforme a decisão' : 'Juros conforme a decisão';
    $('#txt-juros-regra').textContent = regra.juros && regra.juros.descricao ? 'Depois disso: ' + regra.juros.descricao + '. Os meses já remunerados pela SELIC não recebem juros.' : '';
    atualizarJuros();
    mostrar($('#b-continuar'), true);
  }

  function atualizarJuros() {
    mostrar($('#dados-juros'), valorRadio('juros') === 'sim' && !$('#juros-sim').disabled);
    mostrar($('#campo-taxa'), $('#regime-titulo').value === 'fixo');
  }

  form.addEventListener('change', (e) => {
    const n = e.target.name || e.target.id;
    if (n === 'finalidade') atualizarTipos();
    else if (n === 'tipo') atualizarTabela();
    else if (n === 'fase') { atualizarFase(); atualizarTabela(); }
    else if (n === 'juros' || n === 'regime-titulo') atualizarJuros();
  });

  function lerAssistente() {
    const fin = valorRadio('finalidade'); const t = valorRadio('tipo');
    const fimSel = lerMes($('#final-mes'), $('#final-ano'));
    const p = { rotulo: t ? TIPOS[t].titulo : '', tabela: t, competenciaOrigem: lerMes($('#origem-mes'), $('#origem-ano')),
      competenciaFinal: !fimSel || fimSel === $('#final-mes').dataset.padrao ? 'auto' : fimSel, juros: { aplicar: false } };
    if (fin === 'requisicao') {
      p.requisicao = { fase: valorRadio('fase') };
      if (p.requisicao.fase === 'pos') { p.requisicao.tipo = $('#req-tipo').value; p.requisicao.dataApresentacao = $('#req-data').value; }
    }
    if (!(p.requisicao && p.requisicao.fase === 'pos') && valorRadio('juros') === 'sim' && !$('#juros-sim').disabled) {
      p.juros = { aplicar: true, termoInicial: lerMes($('#termo-mes'), $('#termo-ano')), titulo: { tipo: $('#regime-titulo').value } };
      if (p.juros.titulo.tipo === 'fixo') p.juros.titulo.taxaMensal = $('#taxa-titulo').value.trim();
      else p.juros.titulo.serie = 'jurosPoupanca';
    }
    return { fin, p };
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { fin, p } = lerAssistente();
    const erros = [];
    if (!fin) erros.push('Escolha a finalidade.');
    if (!p.tabela) erros.push('Escolha o tipo de crédito.');
    if (!p.competenciaOrigem) erros.push('Escolha o mês e o ano de origem do valor.');
    const posExp = p.requisicao && p.requisicao.fase === 'pos';
    if (p.tabela) {
      const fimSel = lerMes($('#final-mes'), $('#final-ano'));
      const padrao = $('#final-mes').dataset.padrao;
      if (!fimSel) erros.push('Escolha o mês e o ano finais da atualização.');
      else if (fimSel > padrao) erros.push('O mês final não pode passar de ' + Mes.extenso(padrao) + (posExp ? ', mês mais recente com os índices publicados.' : ', última atualização da tabela.'));
      else if (p.competenciaOrigem && fimSel < p.competenciaOrigem) erros.push(posExp ? 'O mês do pagamento não pode ser anterior à data-base.' : 'O mês final não pode ser anterior ao mês de origem.');
    }
    if (p.juros.aplicar) {
      if (!p.juros.termoInicial) erros.push('Informe o termo inicial dos juros (mês e ano).');
      if (p.juros.titulo.tipo === 'fixo') { try { const v = Dec.de(p.juros.titulo.taxaMensal); if (v.eZero()) throw 0; } catch (x) { erros.push('Informe a taxa de juros ao mês definida na decisão (ex.: 0,5).'); } }
    }
    if (p.requisicao && p.requisicao.fase === 'pos' && !p.requisicao.dataApresentacao) erros.push('Informe a data de apresentação ou autuação da requisição.');
    if (!erros.length) erros.push(...SicomMotor.validarParametros(D, p));
    if (erros.length) { $('#erro-assistente').innerHTML = erros.map(esc).join('<br>'); return; }
    $('#erro-assistente').textContent = '';
    perfilAtual = null;
    history.replaceState(null, '', '?' + paraQuery(fin, p));
    abrirCalculo(p, null);
  });

  // ---------- URL ----------
  function paraQuery(fin, p) {
    const q = new URLSearchParams({ f: fin, t: p.tabela, o: p.competenciaOrigem });
    if (p.competenciaFinal && p.competenciaFinal !== 'auto') q.set('fim', p.competenciaFinal);
    if (p.juros.aplicar) { q.set('j', '1'); q.set('ti', p.juros.termoInicial); q.set('jr', p.juros.titulo.tipo); if (p.juros.titulo.taxaMensal) q.set('tx', p.juros.titulo.taxaMensal); }
    if (p.requisicao) { q.set('fase', p.requisicao.fase); if (p.requisicao.tipo) q.set('rt', p.requisicao.tipo); if (p.requisicao.dataApresentacao) q.set('rd', p.requisicao.dataApresentacao); }
    return q.toString();
  }
  function deQuery(q) {
    const t = q.get('t'); if (!t || !TIPOS[t]) return null;
    const p = { rotulo: TIPOS[t].titulo, tabela: t, competenciaOrigem: q.get('o'), competenciaFinal: Mes.valido(q.get('fim')) ? q.get('fim') : 'auto', juros: { aplicar: false } };
    if (q.get('j') === '1') p.juros = { aplicar: true, termoInicial: q.get('ti'), titulo: q.get('jr') === 'serie' ? { tipo: 'serie', serie: 'jurosPoupanca' } : { tipo: 'fixo', taxaMensal: q.get('tx') } };
    if (q.get('fase')) p.requisicao = { fase: q.get('fase') === 'pos' ? 'pos' : 'pre', tipo: q.get('rt') || undefined, dataApresentacao: q.get('rd') || undefined };
    return { fin: q.get('f'), p };
  }
  function finalidadeDe(p) {
    if (p.requisicao) return 'requisicao';
    const f = FINALIDADES.find((x) => x.id !== 'requisicao' && x.tipos.includes(p.tabela));
    return f ? f.id : null;
  }

  // ---------- tela de cálculo ----------
  function abrirCalculo(p, perfil) {
    params = p; perfilAtual = perfil;
    const r = SicomMotor.descrever(D, p);
    $('#titulo-calculo').textContent = perfil ? perfil.titulo : 'Calcular atualização';
    $('#descricao-perfil').textContent = perfil ? perfil.descricao + ' Perfil registrado para o Manual ' + perfil.manual.edicao + (perfil.manual.item !== '—' ? ', capítulo ' + perfil.manual.capitulo + ', item ' + perfil.manual.item : '') + '.' : '';
    const linhas = [['Tipo de crédito', r.tipoCredito], ['Mês de origem', r.origem], ['Atualizado até', r.final], ['Juros', r.juros]];
    if (r.fase) linhas.push(['Fase', r.fase]);
    if (r.demonstracao) linhas.push(['Natureza', 'Demonstração histórica — não usa as tabelas vigentes']);
    $('#resumo').innerHTML = linhas.map(([a, b]) => '<dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd>').join('');
    // Verificação prévia: avisa já na abertura se faltar algum dado oficial.
    const teste = SicomMotor.calcular(D, p, '1,00');
    $('#pendencias').innerHTML = teste.ok ? '' : '<div class="aviso erro"><h3>Este cálculo ainda não pode ser emitido</h3>' + (teste.faltantes ? 'Faltam os seguintes dados:' + lista(teste.faltantes) : lista(teste.erros || [])) + '</div>';
    mostrar($('#tela-calculo'), true); mostrar($('#tela-inicio'), false); mostrar($('#resultado'), false);
    $('#valor').value = perfil && perfil.valorExemplo ? perfil.valorExemplo : '';
    $('#erro-valor').textContent = '';
    $('#titulo-calculo').focus();
  }

  $('#alterar').addEventListener('click', () => {
    const pre = Object.assign({ finalidade: finalidadeDe(params) }, params);
    if (params.fatorFixo) { history.replaceState(null, '', location.pathname); montarAssistente({}); }
    else montarAssistente(pre);
    mostrar($('#tela-inicio'), true); mostrar($('#tela-calculo'), false); mostrar($('#resultado'), false);
    $('#titulo-inicio').focus();
    $('#tela-inicio').scrollIntoView({ block: 'start' });
  });

  $('#valor').addEventListener('blur', () => { const r = Dec.lerMoeda($('#valor').value); if (r.ok) $('#valor').value = r.valor.br(2); });

  $('#form-calculo').addEventListener('submit', (e) => {
    e.preventDefault();
    const lido = Dec.lerMoeda($('#valor').value);
    if (!lido.ok) { $('#erro-valor').textContent = lido.erro; $('#valor').setAttribute('aria-invalid', 'true'); $('#valor').focus(); return; }
    $('#erro-valor').textContent = ''; $('#valor').removeAttribute('aria-invalid'); $('#valor').value = lido.valor.br(2);
    renderResultado(SicomMotor.calcular(D, params, lido.valor));
  });

  // ---------- resultado e memória ----------
  // Resumo do cálculo: Principal (valor original + correção monetária) e Juros/SELIC (juros + SELIC).
  function resumoCalculo(r) {
    const s = r.resumo;
    if (!s) return '';
    // Percentuais do total; o de Juros/SELIC é o complemento, para que a soma dê sempre 100%.
    const pPrinc = r.valorAtualizado.eZero() ? null : s.principal.vezes('100').dividir(r.valorAtualizado, 2);
    const pct = (x) => pPrinc === null ? '' : ' <span class="discreto">(' + (x === s.principal ? pPrinc : Dec.de('100').menos(pPrinc)).br(2) + '% do total)</span>';
    const correcao = s.principal.menos(r.valorOriginal);
    return '<section class="resumo-calculo" aria-labelledby="t-resumo"><h3 id="t-resumo">Resumo do cálculo</h3>' +
      '<div class="blocos-resumo">' +
      '<div class="bloco-resumo"><p class="rotulo-bloco">Principal</p><p class="valor-bloco">' + esc(s.principal.reais()) + '</p>' +
        '<p class="composicao">' + (s.indiviso ? 'Fator acumulado único (correção e juros não separados)' : 'Valor original ' + esc(r.valorOriginal.br(2)) + ' + correção monetária ' + esc(correcao.br(2))) + pct(s.principal) + '</p></div>' +
      '<div class="bloco-resumo"><p class="rotulo-bloco">Juros/SELIC</p><p class="valor-bloco">' + esc(s.jurosSelic.reais()) + '</p>' +
        '<p class="composicao">' + (s.jurosSelic.eZero() ? 'Sem juros nem SELIC neste período' : 'Juros de mora + SELIC (índice que reúne correção e juros)') + pct(s.jurosSelic) + '</p></div>' +
      '</div><p class="soma-resumo">Principal ' + esc(s.principal.br(2)) + ' + Juros/SELIC ' + esc(s.jurosSelic.br(2)) + ' = <strong>' + esc(r.valorAtualizado.reais()) + '</strong></p></section>';
  }

  function renderResultado(r) {
    const el = $('#resultado');
    mostrar(el, true);
    if (!r.ok) {
      el.className = 'cartao';
      el.innerHTML = '<div class="aviso erro" style="margin:0"><h2 tabindex="-1" id="t-res">Não foi possível emitir o total</h2>' +
        (r.faltantes ? '<p>' + esc(r.mensagem) + ' Dados ausentes:</p>' + lista(r.faltantes) : lista(r.erros || [])) + '</div>' +
        (r.passos && r.passos.length ? '<p class="discreto">Etapas que puderam ser conferidas: ' + esc(r.passos.map((p) => p.rotulo).join('; ')) + '. Nenhum total parcial é exibido.</p>' : '');
      $('#t-res').focus();
      return;
    }
    const fim = r.competenciaFinal;
    el.className = 'cartao resultado';
    let h = '<p class="rotulo-simulacao"><span class="selo">Simulação</span>' + (r.demonstracao ? ' <span class="selo" style="background:#dce8f5">Demonstração histórica</span>' : '') + '</p>' +
      '<h2 id="t-res" tabindex="-1">Valor atualizado</h2><p class="valor-atualizado">' + esc(r.valorAtualizado.reais()) + '</p>' +
      resumoCalculo(r) +
      '<dl class="numeros"><div><dt>Valor original</dt><dd>' + esc(r.valorOriginal.reais()) + '</dd></div>' +
      '<div><dt>Acréscimo</dt><dd>' + esc(r.acrescimo.reais()) + '</dd></div>' +
      '<div><dt>Data-base (valores em)</dt><dd>' + esc(Mes.extenso(fim)) + '</dd></div>' +
      '<div><dt>Mês de origem</dt><dd>' + esc(Mes.extenso(r.competenciaOrigem)) + '</dd></div></dl>';
    if (r.avisos.length) h += '<div class="aviso">' + lista(r.avisos) + '</div>';
    h += '<div class="botoes nao-imprimir"><button type="button" class="btn" id="imprimir">Imprimir memória de cálculo</button><button type="button" class="btn" id="copiar">Copiar link deste cálculo</button><span id="copiado" class="discreto" role="status"></span></div>';
    h += '<section class="memoria" aria-labelledby="t-mem"><h3 id="t-mem">Memória de cálculo</h3><div style="overflow-x:auto"><table><caption class="sr">Etapas do cálculo</caption><thead><tr><th scope="col">Etapa</th><th scope="col">Operação</th><th scope="col" style="text-align:right">Valor (R$)</th></tr></thead><tbody>';
    h += '<tr><td>Valor original</td><td class="op">Informado (' + esc(Mes.curto(r.competenciaOrigem)) + ')</td><td class="num">' + esc(r.valorOriginal.br(2)) + '</td></tr>';
    for (const p of r.passos) {
      h += '<tr class="' + (p.total ? 'total' : '') + '"><td>' + esc(p.rotulo) + (p.fonte ? '<br><span class="discreto">Fonte: ' + esc(p.fonte) + '</span>' : '') + '</td><td class="op">' + esc(p.operacao) +
        (p.detalhe && p.detalhe.length ? '<details><summary>Percentuais mês a mês (' + p.detalhe.length + ')</summary><ul class="meses">' + p.detalhe.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></details>' : '') +
        '</td><td class="num">' + esc(p.valor.br(2)) + '</td></tr>';
    }
    h += '</tbody></table></div>';
    if (r.regrasAplicadas) h += '<h3>Regras aplicadas</h3><ul>' + r.regrasAplicadas.map((x) => '<li>' + esc(x) + '</li>').join('') + '<li>Fatores e percentuais com precisão integral; truncamento a centavos em cada etapa.</li></ul>';
    else h += '<h3>Regras aplicadas</h3><ul><li>Coeficientes e percentuais com precisão integral; truncamento a centavos em cada etapa, conforme a fórmula das tabelas oficiais.</li>' +
      (r.componentes.selic.eZero() ? '' : '<li>A SELIC é índice único: já contém correção monetária e juros no período e foi aplicada uma só vez.</li>') +
      (r.componentes.jurosAte2021.eZero() && r.componentes.jurosPosteriores.eZero() ? '' : '<li>Juros simples: exclui o mês de início e inclui o mês da conta (Manual, item 4.1.3, nota 5).</li>') + '</ul>';
    h += '<h3>Fontes</h3><ol>' + r.fontes.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ol>';
    const m = r.manual;
    h += '<p class="discreto">' + (m ? 'Manual de Cálculos: edição ' + esc(m.edicao) + (m.norma ? ', ' + esc(m.norma) : '') + '. ' : '') + (D ? 'Dados oficiais versão ' + esc(D.versao) + '. ' : '') +
      (perfilAtual ? 'Perfil: ' + esc(perfilAtual.id) + '. ' : '') + 'Simulação gerada em ' + esc(dataHora()) + '. Não substitui o cálculo do juízo.</p></section>';
    el.innerHTML = h;
    $('#imprimir').onclick = () => window.print();
    $('#copiar').onclick = async () => { try { await navigator.clipboard.writeText(location.href); $('#copiado').textContent = 'Link copiado (o valor não vai no link).'; } catch (e) { $('#copiado').textContent = location.href; } };
    $('#t-res').focus();
  }

  // ---------- início ----------
  if (!renderVersao()) { mostrar($('#tela-inicio'), false); return; }
  renderPerfis();
  const q = new URLSearchParams(location.search);
  const idPerfil = q.get('perfil');
  if (idPerfil) {
    const p = perfis.find((x) => x.id === idPerfil);
    if (p) {
      // ?perfil=<id>&fim=AAAA-MM permite escolher um mês final anterior sem alterar o perfil.
      const fimUrl = q.get('fim');
      const par = !p.parametros.fatorFixo && Mes.valido(fimUrl) ? Object.assign({}, p.parametros, { competenciaFinal: fimUrl }) : p.parametros;
      abrirCalculo(par, p); return;
    }
    $('#aviso-dados').insertAdjacentHTML('beforeend', '<div class="aviso erro">Perfil "' + esc(idPerfil) + '" não encontrado. Escolha os dados abaixo.</div>');
  }
  const doLink = deQuery(q);
  if (doLink && SicomMotor.validarParametros(D, doLink.p).length === 0) { abrirCalculo(doLink.p, null); return; }
  montarAssistente({});
})();

// Perfil de acesso: os links da administração ficam ocultos e só aparecem quando o servidor local
// foi iniciado no perfil administrador (servidor.ps1 -Admin), que responde em api/perfil.
// No site público a resposta não existe (404) e os links continuam ocultos.
if (SicomDados.ambienteLocal && location.protocol.startsWith('http')) {
  fetch('api/perfil', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const nav = document.getElementById('links-admin');
    if (nav && j && j.perfil === 'administrador') nav.hidden = false;
  }).catch(() => {});
}

// Funcionamento offline quando publicado em servidor (http/https): guarda os arquivos validados no navegador.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
