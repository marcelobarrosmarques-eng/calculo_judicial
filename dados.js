/*
 * Carregamento dos dados validados (funciona offline: tudo vem de arquivos locais).
 * Ordem: pacote publicado (data/dados-oficiais.js) e perfis (data/perfis.js).
 * Se a Administração publicou uma versão "neste navegador" (localStorage), ela é usada
 * e a interface avisa. A versão local pode ser descartada a qualquer momento.
 */
(function (raiz) {
  'use strict';
  const CH_DADOS = 'sicom.dados.local';
  const CH_PERFIS = 'sicom.perfis.local';
  const CH_HIST = 'sicom.dados.versoes';

  // Versões "publicadas neste navegador" só valem na cópia local (perfil administrador).
  // No site público elas são ignoradas: todos veem apenas os dados publicados no servidor.
  const ambienteLocal = (function () {
    try { return location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]', '::1'].indexOf(location.hostname) >= 0; } catch (e) { return false; }
  })();

  function lerLocal(ch) { if (!ambienteLocal) return null; try { const t = localStorage.getItem(ch); return t ? JSON.parse(t) : null; } catch (e) { return null; } }

  function carregar() {
    const publicado = raiz.SICOM_DADOS || null;
    const perfisPub = raiz.SICOM_PERFIS || { perfis: [] };
    const local = lerLocal(CH_DADOS);
    const perfisLocal = lerLocal(CH_PERFIS);
    let dados = publicado, origem = 'publicado';
    if (local && local.formato === 'sicom-dados/1' && local.tabelas) { dados = local; origem = 'local'; }
    const perfis = perfisLocal && Array.isArray(perfisLocal.perfis) ? perfisLocal : perfisPub;
    return { dados, origem, perfis: perfis.perfis, origemPerfis: perfisLocal ? 'local' : 'publicado', publicado };
  }

  function publicarLocal(pacote) {
    const hist = lerLocal(CH_HIST) || [];
    const atual = lerLocal(CH_DADOS);
    if (atual) hist.unshift({ versao: atual.versao, data: atual.publicadoEm, pacote: atual });
    localStorage.setItem(CH_HIST, JSON.stringify(hist.slice(0, 5)));
    localStorage.setItem(CH_DADOS, JSON.stringify(pacote));
  }
  function versoesLocais() { return lerLocal(CH_HIST) || []; }
  function restaurarLocal(versao) {
    const v = versoesLocais().find((x) => x.versao === versao);
    if (!v) return false; localStorage.setItem(CH_DADOS, JSON.stringify(v.pacote)); return true;
  }
  function descartarLocal() { localStorage.removeItem(CH_DADOS); }
  function publicarPerfisLocal(p) { localStorage.setItem(CH_PERFIS, JSON.stringify(p)); }
  function descartarPerfisLocal() { localStorage.removeItem(CH_PERFIS); }

  raiz.SicomDados = { ambienteLocal, carregar, publicarLocal, versoesLocais, restaurarLocal, descartarLocal, publicarPerfisLocal, descartarPerfisLocal };
})(typeof self !== 'undefined' ? self : this);
