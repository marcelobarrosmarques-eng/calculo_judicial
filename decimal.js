/*
 * Decimal exato baseado em BigInt.
 * Um valor é representado por { n: BigInt, s: escala } => n / 10^s.
 * Nunca usa ponto flutuante: coeficientes e valores monetários preservam
 * toda a precisão até o passo em que a metodologia manda truncar/arredondar.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Dec = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEZ = 10n;
  function pot10(s) { let r = 1n; for (let i = 0; i < s; i++) r *= DEZ; return r; }

  function Dec(n, s) { this.n = n; this.s = s; }

  /** Converte texto numérico. Aceita "1,2414697509", "43,89%", "-0,5", "12345.67" (ponto decimal só se for o único separador). */
  Dec.de = function (v) {
    if (v instanceof Dec) return v;
    if (typeof v === 'bigint') return new Dec(v, 0);
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) throw new Error('Use texto para valores não inteiros (evita ponto flutuante).');
      return new Dec(BigInt(v), 0);
    }
    let t = String(v).trim().replace('%', '').replace(/\s/g, '');
    let neg = false;
    if (t.startsWith('-')) { neg = true; t = t.slice(1); }
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(t)) throw new Error('Número inválido: "' + v + '"');
    const [int, frac = ''] = t.split('.');
    const n = BigInt(int + frac) * (neg ? -1n : 1n);
    return new Dec(n, frac.length);
  };

  Dec.zero = new Dec(0n, 0);
  Dec.um = new Dec(1n, 0);

  function alinhar(a, b) {
    if (a.s === b.s) return [a.n, b.n, a.s];
    if (a.s > b.s) return [a.n, b.n * pot10(a.s - b.s), a.s];
    return [a.n * pot10(b.s - a.s), b.n, b.s];
  }

  Dec.prototype.mais = function (o) { o = Dec.de(o); const [x, y, s] = alinhar(this, o); return new Dec(x + y, s); };
  Dec.prototype.menos = function (o) { o = Dec.de(o); const [x, y, s] = alinhar(this, o); return new Dec(x - y, s); };
  Dec.prototype.vezes = function (o) { o = Dec.de(o); return new Dec(this.n * o.n, this.s + o.s); };
  /** Divisão truncada com 'casas' casas decimais de precisão (use arredondar() depois, se a regra pedir). */
  Dec.prototype.dividir = function (o, casas) {
    o = Dec.de(o);
    if (o.n === 0n) throw new Error('Divisão por zero.');
    const num = this.n * pot10(o.s + casas);
    const den = o.n * pot10(this.s);
    return new Dec(num / den, casas);
  };
  /** Divide por 10^k sem perda (ex.: percentual/100 => porCem). */
  Dec.prototype.desloca = function (k) { return new Dec(this.n, this.s + k); };
  Dec.prototype.porCem = function () { return this.desloca(2); };
  Dec.prototype.cmp = function (o) { o = Dec.de(o); const [x, y] = alinhar(this, o); return x < y ? -1 : x > y ? 1 : 0; };
  Dec.prototype.eZero = function () { return this.n === 0n; };
  Dec.prototype.negativo = function () { return this.n < 0n; };

  /** Trunca (em direção a zero) para d casas. */
  Dec.prototype.truncar = function (d) {
    if (this.s <= d) return new Dec(this.n * pot10(d - this.s), d);
    const q = this.n / pot10(this.s - d); // BigInt divide em direção a zero
    return new Dec(q, d);
  };

  /** Arredonda meio-para-cima (afastando de zero) para d casas. */
  Dec.prototype.arredondar = function (d) {
    if (this.s <= d) return new Dec(this.n * pot10(d - this.s), d);
    const f = pot10(this.s - d);
    const abs = this.n < 0n ? -this.n : this.n;
    let q = abs / f; const r = abs % f;
    if (r * 2n >= f) q += 1n;
    return new Dec(this.n < 0n ? -q : q, d);
  };

  /** Aplica a regra declarada pela metodologia: 'truncar' | 'arredondar'. */
  Dec.prototype.ajustar = function (d, regra) { return regra === 'arredondar' ? this.arredondar(d) : this.truncar(d); };

  /** Remove zeros à direita (só para exibição de fatores). */
  Dec.prototype.normalizar = function () {
    let n = this.n, s = this.s;
    while (s > 0 && n % DEZ === 0n) { n /= DEZ; s--; }
    return new Dec(n, s);
  };

  /** Texto canônico com ponto decimal (para comparação/armazenamento). */
  Dec.prototype.toString = function () {
    const neg = this.n < 0n; let a = (neg ? -this.n : this.n).toString();
    if (this.s > 0) { a = a.padStart(this.s + 1, '0'); a = a.slice(0, -this.s) + '.' + a.slice(-this.s); }
    return (neg ? '-' : '') + a;
  };

  /** Formato brasileiro. casas: número fixo de casas (ou mantém a escala atual). milhar: separador de milhar. */
  Dec.prototype.br = function (casas, milhar = true) {
    const v = casas === undefined ? this : this.truncar(casas);
    const [i, f] = v.toString().split('.');
    const neg = i.startsWith('-'); let int = neg ? i.slice(1) : i;
    if (milhar) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + int + (f !== undefined ? ',' + f : '');
  };

  Dec.prototype.reais = function () { return 'R$ ' + this.truncar(2).br(2); };

  /**
   * Interpreta valor monetário digitado ou colado: "R$ 12.345,67", "12345,67", "12.345", "1.234.567,8", "12345.67".
   * Retorna { ok, valor: Dec, erro }.
   */
  Dec.lerMoeda = function (entrada) {
    let t = String(entrada == null ? '' : entrada).replace(/ /g, ' ').trim();
    if (!t) return { ok: false, erro: 'Informe o valor original.' };
    t = t.replace(/^R\$\s*/i, '').replace(/\s/g, '');
    if (t.startsWith('-')) return { ok: false, erro: 'O valor deve ser positivo.' };
    let norm;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^\d+(,\d+)?$/.test(t)) {
      norm = t.replace(/\./g, '').replace(',', '.');
    } else if (/^\d+\.\d{1,2}$/.test(t)) {
      norm = t; // ponto decimal único com até 2 casas (valor colado de outro sistema)
    } else {
      return { ok: false, erro: 'Valor inválido. Use o formato brasileiro, por exemplo 12.345,67.' };
    }
    const frac = (norm.split('.')[1] || '');
    if (frac.length > 2) return { ok: false, erro: 'Use no máximo duas casas decimais (centavos).' };
    const v = Dec.de(norm);
    if (v.eZero()) return { ok: false, erro: 'O valor deve ser maior que zero.' };
    return { ok: true, valor: v.truncar(2) };
  };

  return Dec;
});
