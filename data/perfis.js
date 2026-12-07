/*
 * Perfis de cálculo com parâmetros pré-validados. Cada perfil tem link próprio:
 *   index.html?perfil=<id>
 * Campos:
 *   id, titulo, finalidade, descricao
 *   manual: { edicao, capitulo, item }  -> versão do Manual e dispositivo que fundamenta o perfil
 *   parametros: entrada do motor (tabela, competenciaOrigem, competenciaFinal 'auto', juros, requisicao, fatorFixo)
 * Perfis com dados ausentes aparecem como "indisponíveis", com o dado que falta.
 */
window.SICOM_PERFIS = {
  formato: 'sicom-perfis/1',
  atualizadoEm: '2026-12-07',
  perfis: [
    {
      id: 'servidor-2019-05', finalidade: 'condenacao',
      titulo: 'Servidor público — parcela de maio de 2019',
      descricao: 'Crédito de servidor ou empregado público contra a Fazenda Pública, correção pela tabela e SELIC (EC 113/2021).',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.2.1.1' },
      parametros: { rotulo: 'Servidores e empregados públicos (devedor Fazenda Pública)', tabela: 'servidores', competenciaOrigem: '2019-05', competenciaFinal: 'auto', juros: { aplicar: false } }
    },
    {
      id: 'fazenda-2020-01', finalidade: 'condenacao',
      titulo: 'Condenação da Fazenda Pública — janeiro de 2020',
      descricao: 'Ações condenatórias em geral com devedor Fazenda Pública.',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.2.1.1' },
      parametros: { rotulo: 'Ações condenatórias em geral — devedor Fazenda Pública', tabela: 'fazenda', competenciaOrigem: '2020-01', competenciaFinal: 'auto', juros: { aplicar: false } }
    },
    {
      id: 'previdenciario-2019-05', finalidade: 'previdenciario',
      titulo: 'Benefício previdenciário — maio de 2019',
      descricao: 'Parcela de benefício previdenciário, correção pelo INPC e SELIC (EC 113/2021).',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.3.1.1' },
      parametros: { rotulo: 'Benefício previdenciário', tabela: 'previdenciario', competenciaOrigem: '2019-05', competenciaFinal: 'auto', juros: { aplicar: false } }
    },
    {
      id: 'previdenciario-juros-2019-05', finalidade: 'previdenciario',
      titulo: 'Benefício previdenciário com juros — maio de 2019, citação em 01/2021, 0,5% a.m.',
      descricao: 'Exemplo de cálculo com juros: só é emitido quando a taxa legal de todos os meses estiver publicada.',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.3.1.1 e 4.3.2' },
      parametros: { rotulo: 'Benefício previdenciário (com juros de mora)', tabela: 'previdenciario', competenciaOrigem: '2019-05', competenciaFinal: 'auto',
        juros: { aplicar: true, termoInicial: '2021-01', titulo: { tipo: 'fixo', taxaMensal: '0,5' } } }
    },
    {
      id: 'indebito-2020-03', finalidade: 'tributario',
      titulo: 'Restituição de tributo — pagamento de março de 2020',
      descricao: 'Repetição de indébito tributário: SELIC desde 01/1996 como encargo único.',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.4.1' },
      parametros: { rotulo: 'Repetição de indébito tributário', tabela: 'indebito', competenciaOrigem: '2020-03', competenciaFinal: 'auto', juros: { aplicar: false } }
    },
    {
      id: 'desapropriacao-2015-06', finalidade: 'desapropriacao',
      titulo: 'Desapropriação — junho de 2015',
      descricao: 'Correção da indenização de desapropriação pela tabela e SELIC (EC 113/2021).',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.5.1.1 e 4.6.1.1' },
      parametros: { rotulo: 'Desapropriações', tabela: 'desapropriacoes', competenciaOrigem: '2015-06', competenciaFinal: 'auto', juros: { aplicar: false } }
    },
    {
      id: 'nao-fazenda-2019-05', finalidade: 'condenacao',
      titulo: 'Devedor que não é Fazenda Pública — maio de 2019 (somente correção)',
      descricao: 'Correção monetária pelo IPCA-E; juros não incluídos.',
      manual: { edicao: 'Dezembro de 2026', capitulo: '4', item: '4.2.1.1' },
      parametros: { rotulo: 'Devedor não enquadrado como Fazenda Pública', tabela: 'nao_fazenda', competenciaOrigem: '2019-05', competenciaFinal: 'auto', juros: { aplicar: false } }
    },
    {
      id: 'demonstracao-trf6', finalidade: 'demonstracao',
      titulo: 'Demonstração histórica — exemplo do TRF6 (05/2019 a 08/2022)',
      descricao: 'Exemplo histórico: R$ 50.627,00 de 05/2019 atualizado para 08/2022 com fator 1,2414697509 (truncado a centavos). Não usa as tabelas vigentes.',
      manual: { edicao: 'Demonstração histórica', capitulo: '—', item: '—' },
      valorExemplo: '50.627,00',
      parametros: { rotulo: 'Demonstração histórica (TRF6)', fatorFixo: '1,2414697509', competenciaOrigem: '2019-05', competenciaFinal: '2022-08', arredondamento: 'truncar',
        fonteFator: 'Fator acumulado 1,2414697509 de 05/2019 a 08/2022 — exemplo histórico do TRF6' }
    }
  ]
};
