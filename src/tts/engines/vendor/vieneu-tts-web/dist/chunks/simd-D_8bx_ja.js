// src/simd.ts
const uleb = (n) => {
	const out = [];
	do {
		let b = n & 127;
		n >>>= 7;
		if (n) b |= 128;
		out.push(b);
	} while (n);
	return out;
};
const sleb = (n) => {
	const out = [];
	for (;;) {
		const b = n & 127;
		n >>= 7;
		if (n === 0 && !(b & 64) || n === -1 && b & 64) return [...out, b];
		out.push(b | 128);
	}
};
const vec = (items) => [...uleb(items.length), ...items.flat()];
const str = (s) => vec([...s].map((c) => [c.charCodeAt(0)]));
const section = (id, body) => [
	id,
	...uleb(body.length),
	...body
];
const I32 = 127;
const V128 = 123;
const get = (i) => [32, i];
const set = (i) => [33, i];
const i32 = (n) => [65, ...sleb(n)];
const [ADD, MUL, SHL, GE_U, LT_U, F32_ADD] = [
	[106],
	[108],
	[116],
	[79],
	[73],
	[146]
];
const [BLOCK, LOOP, END] = [
	[2, 64],
	[3, 64],
	[11]
];
const brIf = (depth) => [13, depth];
const br = (depth) => [12, depth];
const simd = (op, ...imm) => [
	253,
	...uleb(op),
	...imm
];
const v128Load = (offset) => simd(0, 4, ...uleb(offset));
const v128Store = (offset) => simd(11, 4, ...uleb(offset));
const [EXTEND_LOW, EXTEND_HIGH, DOT, I32X4_ADD] = [
	simd(135),
	simd(136),
	simd(186),
	simd(174)
];
const V128_ZERO = simd(12, ...new Array(16).fill(0));
const F32X4_ADD = simd(228);
const F32X4_MUL = simd(230);
const lane = (l) => simd(31, l);
const F32_STORE = [
	56,
	2,
	0
];
const [TABLE, ROWS, H, VEC, OUT, STRIDE, ROW, STOP, P, V, BYTES, ROW_END, A0] = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	7,
	8,
	9,
	10,
	11,
	12
];
const A = [
	A0,
	A0 + 1,
	A0 + 2,
	A0 + 3
];
const matvecBody = [
	...vec([[6, I32], [4, V128]]),
	...get(H),
	...i32(2),
	...SHL,
	...set(BYTES),
	...get(TABLE),
	...set(ROW),
	...get(OUT),
	...get(ROWS),
	...i32(2),
	...SHL,
	...ADD,
	...set(STOP),
	...BLOCK,
	...LOOP,
	...get(OUT),
	...get(STOP),
	...GE_U,
	...brIf(1),
	...A.flatMap((a) => [...V128_ZERO, ...set(a)]),
	...get(ROW),
	...set(P),
	...get(VEC),
	...set(V),
	...get(ROW),
	...get(BYTES),
	...ADD,
	...set(ROW_END),
	...get(ROW),
	...get(STRIDE),
	...ADD,
	...set(ROW),
	...LOOP,
	...A.flatMap((a, k) => [
		...get(a),
		...get(P),
		...v128Load(16 * k),
		...get(V),
		...v128Load(16 * k),
		...F32X4_MUL,
		...F32X4_ADD,
		...set(a)
	]),
	...get(P),
	...i32(64),
	...ADD,
	...set(P),
	...get(V),
	...i32(64),
	...ADD,
	...set(V),
	...get(P),
	...get(ROW_END),
	...LT_U,
	...brIf(0),
	...END,
	...get(A[0]),
	...get(A[1]),
	...F32X4_ADD,
	...get(A[2]),
	...get(A[3]),
	...F32X4_ADD,
	...F32X4_ADD,
	...set(A[0]),
	...get(OUT),
	...get(A[0]),
	...lane(0),
	...get(A[0]),
	...lane(1),
	...F32_ADD,
	...get(A[0]),
	...lane(2),
	...get(A[0]),
	...lane(3),
	...F32_ADD,
	...F32_ADD,
	...F32_STORE,
	...get(OUT),
	...i32(4),
	...ADD,
	...set(OUT),
	...br(0),
	...END,
	...END,
	...END
];
const [QX, QW, QOUT, QK, QBLOCKS, BLK, WP0, XP, WP, WS, XEND] = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	7,
	8,
	9,
	10
];
const ACC = [
	11,
	12,
	13,
	14
];
const [XA, XB, T] = [
	15,
	16,
	17
];
const group = (j) => [
	...get(ACC[j]),
	...get(WP),
	...v128Load(0),
	...set(T),
	...get(T),
	...EXTEND_LOW,
	...get(XA),
	...DOT,
	...I32X4_ADD,
	...get(T),
	...EXTEND_HIGH,
	...get(XB),
	...DOT,
	...I32X4_ADD,
	...set(ACC[j]),
	...get(WP),
	...get(WS),
	...ADD,
	...set(WP)
];
const qgemvBody = [
	...vec([[6, I32], [7, V128]]),
	...get(QK),
	...i32(4),
	...MUL,
	...set(WS),
	...get(QX),
	...get(QK),
	...i32(8),
	...MUL,
	...ADD,
	...set(XEND),
	...i32(0),
	...set(BLK),
	...BLOCK,
	...LOOP,
	...get(BLK),
	...get(QBLOCKS),
	...GE_U,
	...brIf(1),
	...ACC.flatMap((a) => [...V128_ZERO, ...set(a)]),
	...get(QW),
	...get(BLK),
	...get(WS),
	...MUL,
	...i32(4),
	...MUL,
	...ADD,
	...set(WP0),
	...get(QX),
	...set(XP),
	...LOOP,
	...get(XP),
	...v128Load(0),
	...set(XA),
	...get(XP),
	...v128Load(16),
	...set(XB),
	...get(WP0),
	...set(WP),
	...group(0),
	...group(1),
	...group(2),
	...group(3),
	...get(WP0),
	...i32(16),
	...ADD,
	...set(WP0),
	...get(XP),
	...i32(32),
	...ADD,
	...set(XP),
	...get(XP),
	...get(XEND),
	...LT_U,
	...brIf(0),
	...END,
	...ACC.flatMap((a, j) => [
		...get(QOUT),
		...get(BLK),
		...i32(64),
		...MUL,
		...ADD,
		...get(a),
		...v128Store(16 * j)
	]),
	...get(BLK),
	...i32(1),
	...ADD,
	...set(BLK),
	...br(0),
	...END,
	...END,
	...END
];
const F32 = 125;
const fconst = (v) => simd(12, ...new Uint8Array(new Float32Array([
	v,
	v,
	v,
	v
]).buffer));
const iconst = (v) => simd(12, ...new Uint8Array(new Int32Array([
	v,
	v,
	v,
	v
]).buffer));
const v128Splat32 = (offset) => simd(9, 2, ...uleb(offset));
const [F32X4_SUB, F32X4_DIV, F32X4_MIN, F32X4_MAX, F32X4_ABS, F32X4_NEAREST] = [
	simd(229),
	simd(231),
	simd(232),
	simd(233),
	simd(224),
	simd(106)
];
const [I32X4_TRUNC, I32X4_SHL, V128_AND, V128_XOR, F32X4_SPLAT] = [
	simd(248),
	simd(171),
	simd(78),
	simd(81),
	simd(19)
];
const [F32_MIN, F32_MAX, F32_SUB, F32_DIV, F32_EQ, F32_NEAREST, SELECT] = [
	[150],
	[151],
	[147],
	[149],
	[91],
	[144],
	[27]
];
const [I32_AND, I32_OR, I32_SHR_U, CALL] = [
	[113],
	[114],
	[118],
	16
];
const f32c = (v) => [67, ...new Uint8Array(new Float32Array([v]).buffer)];
const [I32X4_SPLAT, F32X4_CONVERT] = [simd(17), simd(250)];
const ilane = (l) => simd(27, l);
/**
* exp of the f32x4 in local `x`, left on the stack, Cephes' expf: x = n·ln2 + r, e^r by a
* degree-6 polynomial, 2^n built in the exponent bits. `t` and `n` are scratch v128 locals.
* x is held to [-87.3, 88.4]: ~1e-38 rather than 0 below, ~2.6e38 rather than ∞ above.
*/
const vexp = (x, t, n) => [
	...get(x),
	...fconst(-87.33654),
	...F32X4_MAX,
	...fconst(88.37626),
	...F32X4_MIN,
	...set(x),
	...get(x),
	...fconst(1.4426950408889634),
	...F32X4_MUL,
	...F32X4_NEAREST,
	...set(n),
	...get(x),
	...get(n),
	...fconst(.693359375),
	...F32X4_MUL,
	...F32X4_SUB,
	...get(n),
	...fconst(-.00021219444),
	...F32X4_MUL,
	...F32X4_SUB,
	...set(x),
	...fconst(.000198756915),
	...get(x),
	...F32X4_MUL,
	...fconst(.0013981999507),
	...F32X4_ADD,
	...get(x),
	...F32X4_MUL,
	...fconst(.0083334519073),
	...F32X4_ADD,
	...get(x),
	...F32X4_MUL,
	...fconst(.041665795894),
	...F32X4_ADD,
	...get(x),
	...F32X4_MUL,
	...fconst(.16666665459),
	...F32X4_ADD,
	...get(x),
	...F32X4_MUL,
	...fconst(.50000001201),
	...F32X4_ADD,
	...get(x),
	...get(x),
	...F32X4_MUL,
	...F32X4_MUL,
	...get(x),
	...F32X4_ADD,
	...fconst(1),
	...F32X4_ADD,
	...set(t),
	...get(n),
	...I32X4_TRUNC,
	...iconst(127),
	...I32X4_ADD,
	...i32(23),
	...I32X4_SHL,
	...get(t),
	...F32X4_MUL
];
const [GA, GB, GC, GM, GK, GN, LDA, LDB, LDC] = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	7,
	8
];
const [PROW, COL, CROW, PA0, PA1, PA2, PA3, PB, PC, AEND, ROWSEND, COLSEND] = [
	9,
	10,
	11,
	12,
	13,
	14,
	15,
	16,
	17,
	18,
	19,
	20
];
const SUMS = Array.from({ length: 16 }, (_, i) => 21 + i);
const [BV, AV] = [[
	37,
	38,
	39,
	40
], 41];
const PA = [
	PA0,
	PA1,
	PA2,
	PA3
];
/** sgemm's body; with `fma`, f32x4.relaxed_madd (one rounding) rather than a multiply then an add. */
const sgemmBodyOf = (fma) => [
	...vec([[12, I32], [21, V128]]),
	...get(GA),
	...set(PROW),
	...get(GC),
	...set(CROW),
	...get(GA),
	...get(GM),
	...get(LDA),
	...MUL,
	...ADD,
	...set(ROWSEND),
	...get(GN),
	...i32(4),
	...MUL,
	...set(COLSEND),
	...BLOCK,
	...LOOP,
	...get(PROW),
	...get(ROWSEND),
	...GE_U,
	...brIf(1),
	...i32(0),
	...set(COL),
	...BLOCK,
	...LOOP,
	...get(COL),
	...get(COLSEND),
	...GE_U,
	...brIf(1),
	...SUMS.flatMap((a) => [...V128_ZERO, ...set(a)]),
	...get(PROW),
	...set(PA0),
	...get(PA0),
	...get(LDA),
	...ADD,
	...set(PA1),
	...get(PA1),
	...get(LDA),
	...ADD,
	...set(PA2),
	...get(PA2),
	...get(LDA),
	...ADD,
	...set(PA3),
	...get(PROW),
	...get(GK),
	...i32(4),
	...MUL,
	...ADD,
	...set(AEND),
	...get(GB),
	...get(COL),
	...ADD,
	...set(PB),
	...LOOP,
	...BV.flatMap((b, c) => [
		...get(PB),
		...v128Load(16 * c),
		...set(b)
	]),
	...PA.flatMap((pa, r) => [
		...get(pa),
		...v128Splat32(0),
		...set(AV),
		...BV.flatMap((b, c) => fma ? [
			...get(AV),
			...get(b),
			...get(SUMS[r * 4 + c]),
			...simd(261),
			...set(SUMS[r * 4 + c])
		] : [
			...get(SUMS[r * 4 + c]),
			...get(AV),
			...get(b),
			...F32X4_MUL,
			...F32X4_ADD,
			...set(SUMS[r * 4 + c])
		])
	]),
	...PA.flatMap((pa) => [
		...get(pa),
		...i32(4),
		...ADD,
		...set(pa)
	]),
	...get(PB),
	...get(LDB),
	...ADD,
	...set(PB),
	...get(PA0),
	...get(AEND),
	...LT_U,
	...brIf(0),
	...END,
	...get(CROW),
	...get(COL),
	...ADD,
	...set(PC),
	...[
		0,
		1,
		2,
		3
	].flatMap((r) => [
		...[
			0,
			1,
			2,
			3
		].flatMap((c) => [
			...get(PC),
			...get(SUMS[r * 4 + c]),
			...v128Store(16 * c)
		]),
		...get(PC),
		...get(LDC),
		...ADD,
		...set(PC)
	]),
	...get(COL),
	...i32(64),
	...ADD,
	...set(COL),
	...br(0),
	...END,
	...END,
	...get(PROW),
	...get(LDA),
	...i32(4),
	...MUL,
	...ADD,
	...set(PROW),
	...get(CROW),
	...get(LDC),
	...i32(4),
	...MUL,
	...ADD,
	...set(CROW),
	...br(0),
	...END,
	...END,
	...END
];
const [SP, SROWS, SN, SLD, SROW, SEND, SQ, SR] = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	7
];
const [SM, SS, SX, ST, SNN] = [
	8,
	9,
	10,
	11,
	12
];
const [SMAX, SSUM] = [13, 14];
const hmax = (v) => [
	...get(v),
	...lane(0),
	...get(v),
	...lane(1),
	...F32_MAX,
	...get(v),
	...lane(2),
	...get(v),
	...lane(3),
	...F32_MAX,
	...F32_MAX
];
const hsum = (v) => [
	...get(v),
	...lane(0),
	...get(v),
	...lane(1),
	...F32_ADD,
	...get(v),
	...lane(2),
	...get(v),
	...lane(3),
	...F32_ADD,
	...F32_ADD
];
const softmaxBody = [
	...vec([
		[4, I32],
		[5, V128],
		[2, F32]
	]),
	...get(SP),
	...set(SROW),
	...i32(0),
	...set(SR),
	...BLOCK,
	...LOOP,
	...get(SR),
	...get(SROWS),
	...GE_U,
	...brIf(1),
	...get(SROW),
	...get(SN),
	...i32(4),
	...MUL,
	...ADD,
	...set(SEND),
	...fconst(-Infinity),
	...set(SM),
	...get(SROW),
	...set(SQ),
	...LOOP,
	...get(SM),
	...get(SQ),
	...v128Load(0),
	...F32X4_MAX,
	...set(SM),
	...get(SQ),
	...i32(16),
	...ADD,
	...set(SQ),
	...get(SQ),
	...get(SEND),
	...LT_U,
	...brIf(0),
	...END,
	...hmax(SM),
	...set(SMAX),
	...get(SMAX),
	...F32X4_SPLAT,
	...set(SM),
	...V128_ZERO,
	...set(SS),
	...get(SROW),
	...set(SQ),
	...LOOP,
	...get(SQ),
	...v128Load(0),
	...get(SM),
	...F32X4_SUB,
	...set(SX),
	...vexp(SX, ST, SNN),
	...set(SX),
	...get(SQ),
	...get(SX),
	...v128Store(0),
	...get(SS),
	...get(SX),
	...F32X4_ADD,
	...set(SS),
	...get(SQ),
	...i32(16),
	...ADD,
	...set(SQ),
	...get(SQ),
	...get(SEND),
	...LT_U,
	...brIf(0),
	...END,
	...hsum(SS),
	...set(SSUM),
	...get(SSUM),
	...F32X4_SPLAT,
	...set(SS),
	...get(SROW),
	...set(SQ),
	...LOOP,
	...get(SQ),
	...get(SQ),
	...v128Load(0),
	...get(SS),
	...F32X4_DIV,
	...v128Store(0),
	...get(SQ),
	...i32(16),
	...ADD,
	...set(SQ),
	...get(SQ),
	...get(SEND),
	...LT_U,
	...brIf(0),
	...END,
	...get(SROW),
	...get(SLD),
	...ADD,
	...set(SROW),
	...get(SR),
	...i32(1),
	...ADD,
	...set(SR),
	...br(0),
	...END,
	...END,
	...END
];
const [EP, EN, EQ, EEND] = [
	0,
	1,
	2,
	3
];
const [EX, EZ, EA, ET, EE, ETMP, ENN] = [
	4,
	5,
	6,
	7,
	8,
	9,
	10
];
const geluBody = [
	...vec([[2, I32], [7, V128]]),
	...get(EP),
	...set(EQ),
	...get(EP),
	...get(EN),
	...i32(4),
	...MUL,
	...ADD,
	...set(EEND),
	...BLOCK,
	...LOOP,
	...get(EQ),
	...get(EEND),
	...GE_U,
	...brIf(1),
	...get(EQ),
	...v128Load(0),
	...set(EX),
	...get(EX),
	...fconst(1.4142135381698608),
	...F32X4_DIV,
	...set(EZ),
	...get(EZ),
	...F32X4_ABS,
	...set(EA),
	...fconst(1),
	...fconst(1),
	...fconst(.3275911),
	...get(EA),
	...F32X4_MUL,
	...F32X4_ADD,
	...F32X4_DIV,
	...set(ET),
	...fconst(1.061405429),
	...get(ET),
	...F32X4_MUL,
	...fconst(-1.453152027),
	...F32X4_ADD,
	...get(ET),
	...F32X4_MUL,
	...fconst(1.421413741),
	...F32X4_ADD,
	...get(ET),
	...F32X4_MUL,
	...fconst(-.284496736),
	...F32X4_ADD,
	...get(ET),
	...F32X4_MUL,
	...fconst(.254829592),
	...F32X4_ADD,
	...get(ET),
	...F32X4_MUL,
	...set(ET),
	...V128_ZERO,
	...get(EA),
	...get(EA),
	...F32X4_MUL,
	...F32X4_SUB,
	...set(EE),
	...vexp(EE, ETMP, ENN),
	...set(EE),
	...fconst(1),
	...get(ET),
	...get(EE),
	...F32X4_MUL,
	...F32X4_SUB,
	...get(EZ),
	...iconst(-2147483648),
	...V128_AND,
	...V128_XOR,
	...fconst(1),
	...F32X4_ADD,
	...get(EX),
	...F32X4_MUL,
	...fconst(.5),
	...F32X4_MUL,
	...set(EX),
	...get(EQ),
	...get(EX),
	...v128Store(0),
	...get(EQ),
	...i32(16),
	...ADD,
	...set(EQ),
	...br(0),
	...END,
	...END,
	...END
];
const [QLX, QLROWS, QLK, QLW, QLN, QLWS, QLOUT, QLPAIRS, QLACC] = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	7,
	8
];
const [QP, QEND, QR, QPP, QROWX, QOUTP] = [
	9,
	10,
	11,
	12,
	13,
	14
];
const [QMIN, QMAX, QSCALE, QZP] = [
	15,
	16,
	17,
	18
];
const [QVA, QVB, QVS, QVZ, QVQ] = [
	19,
	20,
	21,
	22,
	23
];
const pairOf = (a, b) => [
	...get(QVQ),
	...ilane(a),
	...i32(65535),
	...I32_AND,
	...get(QVQ),
	...ilane(b),
	...i32(16),
	...SHL,
	...I32_OR,
	...I32X4_SPLAT
];
const qlinearBody = [
	...vec([
		[6, I32],
		[4, F32],
		[5, V128]
	]),
	...V128_ZERO,
	...set(QVA),
	...V128_ZERO,
	...set(QVB),
	...get(QLX),
	...set(QP),
	...get(QLX),
	...get(QLROWS),
	...get(QLK),
	...MUL,
	...i32(4),
	...MUL,
	...ADD,
	...set(QEND),
	...BLOCK,
	...LOOP,
	...get(QP),
	...get(QEND),
	...GE_U,
	...brIf(1),
	...get(QVA),
	...get(QP),
	...v128Load(0),
	...F32X4_MIN,
	...set(QVA),
	...get(QVB),
	...get(QP),
	...v128Load(0),
	...F32X4_MAX,
	...set(QVB),
	...get(QP),
	...i32(16),
	...ADD,
	...set(QP),
	...br(0),
	...END,
	...END,
	...get(QVA),
	...lane(0),
	...get(QVA),
	...lane(1),
	...F32_MIN,
	...get(QVA),
	...lane(2),
	...get(QVA),
	...lane(3),
	...F32_MIN,
	...F32_MIN,
	...set(QMIN),
	...get(QVB),
	...lane(0),
	...get(QVB),
	...lane(1),
	...F32_MAX,
	...get(QVB),
	...lane(2),
	...get(QVB),
	...lane(3),
	...F32_MAX,
	...F32_MAX,
	...set(QMAX),
	...f32c(1),
	...get(QMAX),
	...get(QMIN),
	...F32_SUB,
	...f32c(255),
	...F32_DIV,
	...get(QMAX),
	...get(QMIN),
	...F32_EQ,
	...SELECT,
	...set(QSCALE),
	...f32c(0),
	...get(QMIN),
	...get(QSCALE),
	...F32_DIV,
	...F32_SUB,
	...f32c(0),
	...F32_MAX,
	...f32c(255),
	...F32_MIN,
	...F32_NEAREST,
	...set(QZP),
	...get(QSCALE),
	...F32X4_SPLAT,
	...set(QVS),
	...get(QZP),
	...F32X4_SPLAT,
	...set(QVZ),
	...i32(0),
	...set(QR),
	...get(QLX),
	...set(QROWX),
	...get(QLOUT),
	...set(QOUTP),
	...BLOCK,
	...LOOP,
	...get(QR),
	...get(QLROWS),
	...GE_U,
	...brIf(1),
	...get(QROWX),
	...set(QP),
	...get(QROWX),
	...get(QLK),
	...i32(4),
	...MUL,
	...ADD,
	...set(QEND),
	...get(QLPAIRS),
	...set(QPP),
	...BLOCK,
	...LOOP,
	...get(QP),
	...get(QEND),
	...GE_U,
	...brIf(1),
	...get(QP),
	...v128Load(0),
	...get(QVS),
	...F32X4_DIV,
	...F32X4_NEAREST,
	...get(QVZ),
	...F32X4_ADD,
	...V128_ZERO,
	...F32X4_MAX,
	...fconst(255),
	...F32X4_MIN,
	...get(QVZ),
	...F32X4_SUB,
	...I32X4_TRUNC,
	...set(QVQ),
	...get(QPP),
	...pairOf(0, 1),
	...v128Store(0),
	...get(QPP),
	...pairOf(2, 3),
	...v128Store(16),
	...get(QP),
	...i32(16),
	...ADD,
	...set(QP),
	...get(QPP),
	...i32(32),
	...ADD,
	...set(QPP),
	...br(0),
	...END,
	...END,
	...get(QLPAIRS),
	...get(QLW),
	...get(QLACC),
	...get(QLK),
	...get(QLN),
	...i32(4),
	...I32_SHR_U,
	CALL,
	1,
	...i32(0),
	...set(QP),
	...get(QLN),
	...i32(4),
	...MUL,
	...set(QEND),
	...BLOCK,
	...LOOP,
	...get(QP),
	...get(QEND),
	...GE_U,
	...brIf(1),
	...get(QOUTP),
	...get(QP),
	...ADD,
	...get(QLACC),
	...get(QP),
	...ADD,
	...v128Load(0),
	...F32X4_CONVERT,
	...get(QVS),
	...get(QLWS),
	...get(QP),
	...ADD,
	...v128Load(0),
	...F32X4_MUL,
	...F32X4_MUL,
	...v128Store(0),
	...get(QP),
	...i32(16),
	...ADD,
	...set(QP),
	...br(0),
	...END,
	...END,
	...get(QROWX),
	...get(QLK),
	...i32(4),
	...MUL,
	...ADD,
	...set(QROWX),
	...get(QOUTP),
	...get(QLN),
	...i32(4),
	...MUL,
	...ADD,
	...set(QOUTP),
	...get(QR),
	...i32(1),
	...ADD,
	...set(QR),
	...br(0),
	...END,
	...END,
	...END
];
const [MSRC, MN, MDST, MP, MEND] = [
	0,
	1,
	2,
	3,
	4
];
const [MG, MS, MT, MNN] = [
	5,
	6,
	7,
	8
];
const siluBody = [
	...vec([[2, I32], [4, V128]]),
	...i32(0),
	...set(MP),
	...get(MN),
	...i32(4),
	...MUL,
	...set(MEND),
	...BLOCK,
	...LOOP,
	...get(MP),
	...get(MEND),
	...GE_U,
	...brIf(1),
	...get(MSRC),
	...get(MP),
	...ADD,
	...v128Load(0),
	...set(MG),
	...V128_ZERO,
	...get(MG),
	...F32X4_SUB,
	...set(MS),
	...vexp(MS, MT, MNN),
	...set(MS),
	...fconst(1),
	...fconst(1),
	...get(MS),
	...F32X4_ADD,
	...F32X4_DIV,
	...set(MS),
	...get(MDST),
	...get(MP),
	...ADD,
	...get(MG),
	...get(MS),
	...F32X4_MUL,
	...get(MSRC),
	...get(MEND),
	...ADD,
	...get(MP),
	...ADD,
	...v128Load(0),
	...F32X4_MUL,
	...v128Store(0),
	...get(MP),
	...i32(16),
	...ADD,
	...set(MP),
	...br(0),
	...END,
	...END,
	...END
];
const CHUNK = 64;
const [GX, GROWS, GKK, GW, GNN, GXS, GWS, GOUT, GLDO] = [
	0,
	1,
	2,
	3,
	4,
	5,
	6,
	7,
	8
];
const [GC0, GCEND, GR, GG, GXP0, GXP1, GXP2, GXP3, GXEND, GWP0, GWP1, GRS, GGS, GOP, GWSP] = [
	9,
	10,
	11,
	12,
	13,
	14,
	15,
	16,
	17,
	18,
	19,
	20,
	21,
	22,
	23
];
const GACC = [
	24,
	25,
	26,
	27,
	28,
	29,
	30,
	31
];
const [GW0L, GW0H, GW1L, GW1H, GXA, GXB, GT, GSC0, GSC1] = [
	32,
	33,
	34,
	35,
	36,
	37,
	38,
	39,
	40
];
const GXP = [
	GXP0,
	GXP1,
	GXP2,
	GXP3
];
const qgemmBody = [
	...vec([[15, I32], [17, V128]]),
	...get(GKK),
	...i32(1),
	...SHL,
	...set(GRS),
	...get(GKK),
	...i32(2),
	...SHL,
	...set(GGS),
	...i32(0),
	...set(GC0),
	...BLOCK,
	...LOOP,
	...get(GC0),
	...get(GNN),
	...GE_U,
	...brIf(1),
	...get(GC0),
	...i32(CHUNK),
	...ADD,
	...get(GNN),
	...get(GC0),
	...i32(CHUNK),
	...ADD,
	...get(GNN),
	...LT_U,
	...SELECT,
	...set(GCEND),
	...i32(0),
	...set(GR),
	...BLOCK,
	...LOOP,
	...get(GR),
	...get(GROWS),
	...GE_U,
	...brIf(1),
	...get(GC0),
	...set(GG),
	...BLOCK,
	...LOOP,
	...get(GG),
	...get(GCEND),
	...GE_U,
	...brIf(1),
	...GACC.flatMap((a) => [...V128_ZERO, ...set(a)]),
	...get(GX),
	...get(GR),
	...get(GRS),
	...MUL,
	...ADD,
	...set(GXP0),
	...get(GXP0),
	...get(GRS),
	...ADD,
	...set(GXP1),
	...get(GXP1),
	...get(GRS),
	...ADD,
	...set(GXP2),
	...get(GXP2),
	...get(GRS),
	...ADD,
	...set(GXP3),
	...get(GXP1),
	...set(GXEND),
	...get(GW),
	...get(GG),
	...get(GKK),
	...MUL,
	...ADD,
	...set(GWP0),
	...get(GWP0),
	...get(GGS),
	...ADD,
	...set(GWP1),
	...LOOP,
	...get(GWP0),
	...v128Load(0),
	...set(GT),
	...get(GT),
	...EXTEND_LOW,
	...set(GW0L),
	...get(GT),
	...EXTEND_HIGH,
	...set(GW0H),
	...get(GWP1),
	...v128Load(0),
	...set(GT),
	...get(GT),
	...EXTEND_LOW,
	...set(GW1L),
	...get(GT),
	...EXTEND_HIGH,
	...set(GW1H),
	...GXP.flatMap((xp, rr) => [
		...get(xp),
		...v128Splat32(0),
		...set(GXA),
		...get(xp),
		...v128Splat32(4),
		...set(GXB),
		...get(GACC[rr * 2]),
		...get(GW0L),
		...get(GXA),
		...DOT,
		...I32X4_ADD,
		...get(GW0H),
		...get(GXB),
		...DOT,
		...I32X4_ADD,
		...set(GACC[rr * 2]),
		...get(GACC[rr * 2 + 1]),
		...get(GW1L),
		...get(GXA),
		...DOT,
		...I32X4_ADD,
		...get(GW1H),
		...get(GXB),
		...DOT,
		...I32X4_ADD,
		...set(GACC[rr * 2 + 1])
	]),
	...GXP.flatMap((xp) => [
		...get(xp),
		...i32(8),
		...ADD,
		...set(xp)
	]),
	...get(GWP0),
	...i32(16),
	...ADD,
	...set(GWP0),
	...get(GWP1),
	...i32(16),
	...ADD,
	...set(GWP1),
	...get(GXP0),
	...get(GXEND),
	...LT_U,
	...brIf(0),
	...END,
	...get(GWS),
	...get(GG),
	...i32(2),
	...SHL,
	...ADD,
	...set(GWSP),
	...get(GXS),
	...F32X4_SPLAT,
	...get(GWSP),
	...v128Load(0),
	...F32X4_MUL,
	...set(GSC0),
	...get(GXS),
	...F32X4_SPLAT,
	...get(GWSP),
	...v128Load(16),
	...F32X4_MUL,
	...set(GSC1),
	...get(GOUT),
	...get(GR),
	...get(GLDO),
	...MUL,
	...ADD,
	...get(GG),
	...i32(2),
	...SHL,
	...ADD,
	...set(GOP),
	...[
		0,
		1,
		2,
		3
	].flatMap((rr) => [
		...get(GOP),
		...get(GACC[rr * 2]),
		...F32X4_CONVERT,
		...get(GSC0),
		...F32X4_MUL,
		...v128Store(0),
		...get(GOP),
		...get(GACC[rr * 2 + 1]),
		...F32X4_CONVERT,
		...get(GSC1),
		...F32X4_MUL,
		...v128Store(16),
		...get(GOP),
		...get(GLDO),
		...ADD,
		...set(GOP)
	]),
	...get(GG),
	...i32(8),
	...ADD,
	...set(GG),
	...br(0),
	...END,
	...END,
	...get(GR),
	...i32(4),
	...ADD,
	...set(GR),
	...br(0),
	...END,
	...END,
	...get(GC0),
	...i32(CHUNK),
	...ADD,
	...set(GC0),
	...br(0),
	...END,
	...END,
	...END
];
const NARROW_I32_S = simd(133);
const [UX, UCOUNT, UQ, UP, UEND, UQP] = [
	0,
	1,
	2,
	3,
	4,
	5
];
const [UMIN, UMAX, USCALE, UZP] = [
	6,
	7,
	8,
	9
];
const [UVA, UVB, UVS, UVZ] = [
	10,
	11,
	12,
	13
];
const quantize4 = (offset) => [
	...get(UP),
	...v128Load(offset),
	...get(UVS),
	...F32X4_DIV,
	...F32X4_NEAREST,
	...get(UVZ),
	...F32X4_ADD,
	...V128_ZERO,
	...F32X4_MAX,
	...fconst(255),
	...F32X4_MIN,
	...get(UVZ),
	...F32X4_SUB,
	...I32X4_TRUNC
];
const quant16Body = [
	...vec([
		[3, I32],
		[4, F32],
		[4, V128]
	]),
	...V128_ZERO,
	...set(UVA),
	...V128_ZERO,
	...set(UVB),
	...get(UX),
	...set(UP),
	...get(UX),
	...get(UCOUNT),
	...i32(2),
	...SHL,
	...ADD,
	...set(UEND),
	...BLOCK,
	...LOOP,
	...get(UP),
	...get(UEND),
	...GE_U,
	...brIf(1),
	...get(UVA),
	...get(UP),
	...v128Load(0),
	...F32X4_MIN,
	...set(UVA),
	...get(UVB),
	...get(UP),
	...v128Load(0),
	...F32X4_MAX,
	...set(UVB),
	...get(UP),
	...i32(16),
	...ADD,
	...set(UP),
	...br(0),
	...END,
	...END,
	...get(UVA),
	...lane(0),
	...get(UVA),
	...lane(1),
	...F32_MIN,
	...get(UVA),
	...lane(2),
	...get(UVA),
	...lane(3),
	...F32_MIN,
	...F32_MIN,
	...set(UMIN),
	...get(UVB),
	...lane(0),
	...get(UVB),
	...lane(1),
	...F32_MAX,
	...get(UVB),
	...lane(2),
	...get(UVB),
	...lane(3),
	...F32_MAX,
	...F32_MAX,
	...set(UMAX),
	...f32c(1),
	...get(UMAX),
	...get(UMIN),
	...F32_SUB,
	...f32c(255),
	...F32_DIV,
	...get(UMAX),
	...get(UMIN),
	...F32_EQ,
	...SELECT,
	...set(USCALE),
	...f32c(0),
	...get(UMIN),
	...get(USCALE),
	...F32_DIV,
	...F32_SUB,
	...f32c(0),
	...F32_MAX,
	...f32c(255),
	...F32_MIN,
	...F32_NEAREST,
	...set(UZP),
	...get(USCALE),
	...F32X4_SPLAT,
	...set(UVS),
	...get(UZP),
	...F32X4_SPLAT,
	...set(UVZ),
	...get(UX),
	...set(UP),
	...get(UQ),
	...set(UQP),
	...BLOCK,
	...LOOP,
	...get(UP),
	...get(UEND),
	...GE_U,
	...brIf(1),
	...get(UQP),
	...quantize4(0),
	...quantize4(16),
	...NARROW_I32_S,
	...v128Store(0),
	...get(UP),
	...i32(32),
	...ADD,
	...set(UP),
	...get(UQP),
	...i32(16),
	...ADD,
	...set(UQP),
	...br(0),
	...END,
	...END,
	...get(USCALE),
	...END
];
/** Local slots after `params` parameters, by name, and their declaration. */
function frame(params, i32s, f32s, v128s) {
	const at = {};
	let n = params;
	for (const x of [
		...i32s,
		...f32s,
		...v128s
	]) at[x] = n++;
	if (n > 127) throw new Error("simd: too many locals");
	return {
		at,
		decl: vec([
			[i32s.length, I32],
			[f32s.length, F32],
			[v128s.length, V128]
		].filter((d) => d[0] > 0))
	};
}
const matvec8Body = (() => {
	const { at: v, decl } = frame(7, [
		"r",
		"wp",
		"xp",
		"xend",
		"sp",
		"op"
	], [], [
		"a0",
		"a1",
		"t"
	]);
	const [TBL, SCALES, ROWS, HH, X, XS, OUTP] = [
		0,
		1,
		2,
		3,
		4,
		5,
		6
	];
	return [
		...decl,
		...get(TBL),
		...set(v.wp),
		...get(SCALES),
		...set(v.sp),
		...get(OUTP),
		...set(v.op),
		...i32(0),
		...set(v.r),
		...BLOCK,
		...LOOP,
		...get(v.r),
		...get(ROWS),
		...GE_U,
		...brIf(1),
		...V128_ZERO,
		...set(v.a0),
		...V128_ZERO,
		...set(v.a1),
		...get(X),
		...set(v.xp),
		...get(X),
		...get(HH),
		...i32(1),
		...SHL,
		...ADD,
		...set(v.xend),
		...LOOP,
		...get(v.wp),
		...v128Load(0),
		...set(v.t),
		...get(v.a0),
		...get(v.t),
		...EXTEND_LOW,
		...get(v.xp),
		...v128Load(0),
		...DOT,
		...I32X4_ADD,
		...set(v.a0),
		...get(v.a1),
		...get(v.t),
		...EXTEND_HIGH,
		...get(v.xp),
		...v128Load(16),
		...DOT,
		...I32X4_ADD,
		...set(v.a1),
		...get(v.wp),
		...i32(16),
		...ADD,
		...set(v.wp),
		...get(v.xp),
		...i32(32),
		...ADD,
		...set(v.xp),
		...get(v.xp),
		...get(v.xend),
		...LT_U,
		...brIf(0),
		...END,
		...get(v.a0),
		...get(v.a1),
		...I32X4_ADD,
		...set(v.a0),
		...get(v.op),
		...get(v.a0),
		...ilane(0),
		...get(v.a0),
		...ilane(1),
		...ADD,
		...get(v.a0),
		...ilane(2),
		...ADD,
		...get(v.a0),
		...ilane(3),
		...ADD,
		178,
		...get(v.sp),
		42,
		2,
		0,
		148,
		...get(XS),
		148,
		...F32_STORE,
		...get(v.op),
		...i32(4),
		...ADD,
		...set(v.op),
		...get(v.sp),
		...i32(4),
		...ADD,
		...set(v.sp),
		...get(v.r),
		...i32(1),
		...ADD,
		...set(v.r),
		...br(0),
		...END,
		...END,
		...END
	];
})();
const RDOT = simd(275);
const [I8X16_SPLAT, I8X16_SHR_U, I32X4_MUL, I32X4_SUB, NARROW_I16_U] = [
	simd(15),
	simd(109),
	simd(181),
	simd(177),
	simd(102)
];
const [EXTMUL_LOW, EXTMUL_HIGH, EXTADD_PAIRS, I16X8_ADD] = [
	simd(156),
	simd(157),
	simd(126),
	simd(142)
];
const [I32_LOAD, I32_STORE, I32_TRUNC_F32_S, I32_SUB] = [
	[
		40,
		2,
		0
	],
	[
		54,
		2,
		0
	],
	[168],
	[107]
];
/** i8x16.shuffle picking the even (0) or odd (1) int32 lanes of two vectors: a0 a2 b0 b2, or a1 a3 b1 b3. */
const lanes32 = (odd) => simd(13, ...[
	0,
	2,
	4,
	6
].flatMap((l) => [
	0,
	1,
	2,
	3
].map((b) => (l + odd) * 4 + b)));
/** Whether the kernel takes its inputs as q − 128 (int8) rather than q (uint8). */
const biased = (kernel) => kernel === "rdot8" || kernel === "extmul" || kernel === "extmul2";
/** The kernel that takes any weights, for one that needs them within ±127. */
const anyWeights = (kernel) => kernel === "rdot8" ? "rdot7" : kernel === "extmul2" ? "extmul" : kernel;
const quant8Body = (bias) => {
	const { at: v, decl } = frame(4, [
		"p",
		"end",
		"qp"
	], [
		"min",
		"max",
		"scale",
		"zp"
	], [
		"va",
		"vb",
		"vs",
		"vz"
	]);
	const [X, COUNT, Q, ZPOUT] = [
		0,
		1,
		2,
		3
	];
	const q4 = (offset) => [
		...get(v.p),
		...v128Load(offset),
		...get(v.vs),
		...F32X4_DIV,
		...F32X4_NEAREST,
		...get(v.vz),
		...F32X4_ADD,
		...V128_ZERO,
		...F32X4_MAX,
		...fconst(255),
		...F32X4_MIN,
		...I32X4_TRUNC
	];
	return [
		...decl,
		...V128_ZERO,
		...set(v.va),
		...V128_ZERO,
		...set(v.vb),
		...get(X),
		...set(v.p),
		...get(X),
		...get(COUNT),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.end),
		...BLOCK,
		...LOOP,
		...get(v.p),
		...get(v.end),
		...GE_U,
		...brIf(1),
		...get(v.va),
		...get(v.p),
		...v128Load(0),
		...F32X4_MIN,
		...set(v.va),
		...get(v.vb),
		...get(v.p),
		...v128Load(0),
		...F32X4_MAX,
		...set(v.vb),
		...get(v.p),
		...i32(16),
		...ADD,
		...set(v.p),
		...br(0),
		...END,
		...END,
		...get(v.va),
		...lane(0),
		...get(v.va),
		...lane(1),
		...F32_MIN,
		...get(v.va),
		...lane(2),
		...get(v.va),
		...lane(3),
		...F32_MIN,
		...F32_MIN,
		...set(v.min),
		...get(v.vb),
		...lane(0),
		...get(v.vb),
		...lane(1),
		...F32_MAX,
		...get(v.vb),
		...lane(2),
		...get(v.vb),
		...lane(3),
		...F32_MAX,
		...F32_MAX,
		...set(v.max),
		...f32c(1),
		...get(v.max),
		...get(v.min),
		...F32_SUB,
		...f32c(255),
		...F32_DIV,
		...get(v.max),
		...get(v.min),
		...F32_EQ,
		...SELECT,
		...set(v.scale),
		...f32c(0),
		...get(v.min),
		...get(v.scale),
		...F32_DIV,
		...F32_SUB,
		...f32c(0),
		...F32_MAX,
		...f32c(255),
		...F32_MIN,
		...F32_NEAREST,
		...set(v.zp),
		...get(ZPOUT),
		...get(v.zp),
		...I32_TRUNC_F32_S,
		...I32_STORE,
		...get(v.scale),
		...F32X4_SPLAT,
		...set(v.vs),
		...get(v.zp),
		...F32X4_SPLAT,
		...set(v.vz),
		...get(X),
		...set(v.p),
		...get(Q),
		...set(v.qp),
		...BLOCK,
		...LOOP,
		...get(v.p),
		...get(v.end),
		...GE_U,
		...brIf(1),
		...get(v.qp),
		...q4(0),
		...q4(16),
		...NARROW_I32_S,
		...q4(32),
		...q4(48),
		...NARROW_I32_S,
		...NARROW_I16_U,
		...bias ? [
			...i32(128),
			...I8X16_SPLAT,
			...V128_XOR
		] : [],
		...v128Store(0),
		...get(v.p),
		...i32(64),
		...ADD,
		...set(v.p),
		...get(v.qp),
		...i32(16),
		...ADD,
		...set(v.qp),
		...br(0),
		...END,
		...END,
		...get(v.scale),
		...END
	];
};
/**
* The parts of a byte kernel that differ: for a "cell" (16 bytes of weights, 4 columns by 4
* of k, times one row's 4 inputs), its int32 sums, how they take in a product, and the 4
* columns' sums at the end. `v`: the kernel's locals by name.
*/
const dots = (kernel) => {
	const rdot = (w, x, acc) => [
		...get(w),
		...get(x),
		...get(acc),
		...RDOT,
		...set(acc)
	];
	if (kernel === "rdot7") return {
		/** Sums of a cell. */
		sums: ["h", "l"],
		/** Vector locals for a row's inputs, and constants. */
		inputs: [
			"xh",
			"xl",
			"m7"
		],
		init: (v) => [
			...i32(127),
			...I8X16_SPLAT,
			...set(v.m7)
		],
		/** The 4 inputs at address local `xp`, splat, into the input locals. */
		load: (v, xp) => [
			...get(xp),
			...v128Splat32(0),
			...set(v.xl),
			...get(v.xl),
			...i32(7),
			...I8X16_SHR_U,
			...set(v.xh),
			...get(v.xl),
			...get(v.m7),
			...V128_AND,
			...set(v.xl)
		],
		/** cell += weights (local `w`) · inputs */
		step: (v, w, cell) => [...rdot(w, v.xh, cell[0]), ...rdot(w, v.xl, cell[1])],
		/** The cell's 4 columns' sums, on the stack. */
		total: (cell) => [
			...get(cell[0]),
			...i32(7),
			...I32X4_SHL,
			...get(cell[1]),
			...I32X4_ADD
		]
	};
	const one = {
		inputs: ["xv"],
		init: () => [],
		load: (v, xp) => [
			...get(xp),
			...v128Splat32(0),
			...set(v.xv)
		]
	};
	if (kernel === "rdot8") return {
		...one,
		sums: ["a"],
		step: (v, w, cell) => rdot(w, v.xv, cell[0]),
		total: (cell) => get(cell[0])
	};
	const mul = {
		...one,
		sums: ["a", "b"],
		step: (v, w, cell) => [
			...get(cell[0]),
			...get(w),
			...get(v.xv),
			...EXTMUL_LOW,
			...EXTADD_PAIRS,
			...I32X4_ADD,
			...set(cell[0]),
			...get(cell[1]),
			...get(w),
			...get(v.xv),
			...EXTMUL_HIGH,
			...EXTADD_PAIRS,
			...I32X4_ADD,
			...set(cell[1])
		],
		total: (cell) => [
			...get(cell[0]),
			...get(cell[1]),
			...lanes32(0),
			...get(cell[0]),
			...get(cell[1]),
			...lanes32(1),
			...I32X4_ADD
		]
	};
	if (kernel === "extmul") return mul;
	return {
		...mul,
		inputs: ["xv", "xw"],
		/** Two steps of k at once ('extmul2'): the inputs of both, then both steps' products of a cell, added as int16. */
		pair: {
			load: (v, xp) => [
				...get(xp),
				...v128Splat32(0),
				...set(v.xv),
				...get(xp),
				...v128Splat32(4),
				...set(v.xw)
			],
			/** cell += weights `w` · the first step's inputs + weights `w2` · the second step's */
			step: (v, w, w2, cell) => [EXTMUL_LOW, EXTMUL_HIGH].flatMap((half, i) => [
				...get(cell[i]),
				...get(w),
				...get(v.xv),
				...half,
				...get(w2),
				...get(v.xw),
				...half,
				...I16X8_ADD,
				...EXTADD_PAIRS,
				...I32X4_ADD,
				...set(cell[i])
			])
		}
	};
};
/** The pair of steps of a kernel that has one ('extmul2'). */
const pairOf2 = (d) => "pair" in d ? d.pair : null;
const qgemm8Body = (kernel) => {
	const d = dots(kernel);
	const R = kernel === "rdot7" ? 2 : 4;
	const rows = Array.from({ length: R }, (_, r) => r);
	const { at: v, decl } = frame(11, [
		"c0",
		"cend",
		"r",
		"g",
		...rows.map((r) => `xp${r}`),
		"xend",
		"xpairs",
		"wp",
		"op",
		"wsp",
		"sp"
	], [], [
		...rows.flatMap((r) => [0, 1].flatMap((c) => d.sums.map((s) => `${s}${r}${c}`))),
		"w0",
		"w1",
		"w2",
		"w3",
		...d.inputs,
		"sc0",
		"sc1",
		"zv"
	]);
	const [Q, ROWS, K, W, N, XS, ZP, WS, SUMS, OUT, LDO] = [
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		10
	];
	/** The sums of row r's cell on weights vector c (columns 4c … 4c + 3 of the 8). */
	const cell = (r, c) => d.sums.map((s) => v[`${s}${r}${c}`]);
	const xp = rows.map((r) => v[`xp${r}`]);
	const pair = pairOf2(d);
	/** One step of k (4 of them) for every row: a line of weights, 4 inputs a row. */
	const step = [
		...get(v.wp),
		...v128Load(0),
		...set(v.w0),
		...get(v.wp),
		...v128Load(16),
		...set(v.w1),
		...rows.flatMap((r) => [
			...d.load(v, xp[r]),
			...d.step(v, v.w0, cell(r, 0)),
			...d.step(v, v.w1, cell(r, 1))
		]),
		...xp.flatMap((p) => [
			...get(p),
			...i32(4),
			...ADD,
			...set(p)
		]),
		...get(v.wp),
		...i32(64),
		...ADD,
		...set(v.wp)
	];
	/** The loop over k: by pairs of steps while there are two ('extmul2'), then a last one if k / 4 is odd. */
	const overK = pair ? [
		...get(xp[0]),
		...get(K),
		...i32(-8),
		...I32_AND,
		...ADD,
		...set(v.xpairs),
		...BLOCK,
		...LOOP,
		...get(xp[0]),
		...get(v.xpairs),
		...GE_U,
		...brIf(1),
		...get(v.wp),
		...v128Load(0),
		...set(v.w0),
		...get(v.wp),
		...v128Load(16),
		...set(v.w1),
		...get(v.wp),
		...v128Load(64),
		...set(v.w2),
		...get(v.wp),
		...v128Load(80),
		...set(v.w3),
		...rows.flatMap((r) => [
			...pair.load(v, xp[r]),
			...pair.step(v, v.w0, v.w2, cell(r, 0)),
			...pair.step(v, v.w1, v.w3, cell(r, 1))
		]),
		...xp.flatMap((p) => [
			...get(p),
			...i32(8),
			...ADD,
			...set(p)
		]),
		...get(v.wp),
		...i32(128),
		...ADD,
		...set(v.wp),
		...br(0),
		...END,
		...END,
		...BLOCK,
		...get(xp[0]),
		...get(v.xend),
		...GE_U,
		...brIf(0),
		...step,
		...END
	] : [
		...LOOP,
		...step,
		...get(xp[0]),
		...get(v.xend),
		...LT_U,
		...brIf(0),
		...END
	];
	return [
		...decl,
		...d.init(v),
		...get(ZP),
		...I32X4_SPLAT,
		...set(v.zv),
		...i32(0),
		...set(v.c0),
		...BLOCK,
		...LOOP,
		...get(v.c0),
		...get(N),
		...GE_U,
		...brIf(1),
		...get(v.c0),
		...i32(CHUNK),
		...ADD,
		...get(N),
		...get(v.c0),
		...i32(CHUNK),
		...ADD,
		...get(N),
		...LT_U,
		...SELECT,
		...set(v.cend),
		...i32(0),
		...set(v.r),
		...BLOCK,
		...LOOP,
		...get(v.r),
		...get(ROWS),
		...GE_U,
		...brIf(1),
		...get(v.c0),
		...set(v.g),
		...BLOCK,
		...LOOP,
		...get(v.g),
		...get(v.cend),
		...GE_U,
		...brIf(1),
		...rows.flatMap((r) => [0, 1].flatMap((c) => cell(r, c).flatMap((a) => [...V128_ZERO, ...set(a)]))),
		...get(Q),
		...get(v.r),
		...get(K),
		...MUL,
		...ADD,
		...set(xp[0]),
		...rows.slice(1).flatMap((r) => [
			...get(xp[r - 1]),
			...get(K),
			...ADD,
			...set(xp[r])
		]),
		...get(xp[0]),
		...get(K),
		...ADD,
		...set(v.xend),
		...get(W),
		...get(v.g),
		...i32(-16),
		...I32_AND,
		...get(K),
		...MUL,
		...ADD,
		...get(v.g),
		...i32(8),
		...I32_AND,
		...i32(2),
		...SHL,
		...ADD,
		...set(v.wp),
		...overK,
		...get(WS),
		...get(v.g),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.wsp),
		...get(SUMS),
		...get(v.g),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.sp),
		...get(XS),
		...F32X4_SPLAT,
		...get(v.wsp),
		...v128Load(0),
		...F32X4_MUL,
		...set(v.sc0),
		...get(XS),
		...F32X4_SPLAT,
		...get(v.wsp),
		...v128Load(16),
		...F32X4_MUL,
		...set(v.sc1),
		...get(v.zv),
		...get(v.sp),
		...v128Load(0),
		...I32X4_MUL,
		...set(v.w0),
		...get(v.zv),
		...get(v.sp),
		...v128Load(16),
		...I32X4_MUL,
		...set(v.w1),
		...get(OUT),
		...get(v.r),
		...get(LDO),
		...MUL,
		...ADD,
		...get(v.g),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.op),
		...rows.flatMap((r) => [
			...get(v.op),
			...d.total(cell(r, 0)),
			...get(v.w0),
			...I32X4_SUB,
			...F32X4_CONVERT,
			...get(v.sc0),
			...F32X4_MUL,
			...v128Store(0),
			...get(v.op),
			...d.total(cell(r, 1)),
			...get(v.w1),
			...I32X4_SUB,
			...F32X4_CONVERT,
			...get(v.sc1),
			...F32X4_MUL,
			...v128Store(16),
			...get(v.op),
			...get(LDO),
			...ADD,
			...set(v.op)
		]),
		...get(v.g),
		...i32(8),
		...ADD,
		...set(v.g),
		...br(0),
		...END,
		...END,
		...get(v.r),
		...i32(R),
		...ADD,
		...set(v.r),
		...br(0),
		...END,
		...END,
		...get(v.c0),
		...i32(CHUNK),
		...ADD,
		...set(v.c0),
		...br(0),
		...END,
		...END,
		...END
	];
};
const QUANT8 = 10;
const qlinear8Body = (kernel) => {
	const d = dots(kernel);
	const groups = [
		0,
		1,
		2,
		3
	];
	const { at: v, decl } = frame(10, [
		"r",
		"xrow",
		"orow",
		"j",
		"xp",
		"xend",
		"xpairs",
		"wp",
		"zp",
		"wsp",
		"sp"
	], ["scale"], [
		...groups.flatMap((g) => d.sums.map((s) => `${s}${g}`)),
		"wv",
		"wv2",
		...d.inputs,
		"vs",
		"zv"
	]);
	const [X, ROWS, K, W, N, WS, SUMS, OUT, Q, ZPAT] = [
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9
	];
	const cell = (g) => d.sums.map((s) => v[`${s}${g}`]);
	const pair = pairOf2(d);
	/** One step of k (4 of them): a line of the weights, the row's 4 inputs. */
	const step = [
		...d.load(v, v.xp),
		...groups.flatMap((g) => [
			...get(v.wp),
			...v128Load(16 * g),
			...set(v.wv),
			...d.step(v, v.wv, cell(g))
		]),
		...get(v.wp),
		...i32(64),
		...ADD,
		...set(v.wp),
		...get(v.xp),
		...i32(4),
		...ADD,
		...set(v.xp)
	];
	/** The loop over k: by pairs of steps while there are two ('extmul2'), then a last one if k / 4 is odd. */
	const overK = pair ? [
		...get(v.xp),
		...get(K),
		...i32(-8),
		...I32_AND,
		...ADD,
		...set(v.xpairs),
		...BLOCK,
		...LOOP,
		...get(v.xp),
		...get(v.xpairs),
		...GE_U,
		...brIf(1),
		...pair.load(v, v.xp),
		...groups.flatMap((g) => [
			...get(v.wp),
			...v128Load(16 * g),
			...set(v.wv),
			...get(v.wp),
			...v128Load(64 + 16 * g),
			...set(v.wv2),
			...pair.step(v, v.wv, v.wv2, cell(g))
		]),
		...get(v.wp),
		...i32(128),
		...ADD,
		...set(v.wp),
		...get(v.xp),
		...i32(8),
		...ADD,
		...set(v.xp),
		...br(0),
		...END,
		...END,
		...BLOCK,
		...get(v.xp),
		...get(v.xend),
		...GE_U,
		...brIf(0),
		...step,
		...END
	] : [
		...LOOP,
		...step,
		...get(v.xp),
		...get(v.xend),
		...LT_U,
		...brIf(0),
		...END
	];
	return [
		...decl,
		...get(X),
		...get(ROWS),
		...get(K),
		...MUL,
		...get(Q),
		...get(ZPAT),
		CALL,
		QUANT8,
		...set(v.scale),
		...get(ZPAT),
		...I32_LOAD,
		...biased(kernel) ? [...i32(128), ...I32_SUB] : [],
		...set(v.zp),
		...d.init(v),
		...get(v.scale),
		...F32X4_SPLAT,
		...set(v.vs),
		...get(v.zp),
		...I32X4_SPLAT,
		...set(v.zv),
		...i32(0),
		...set(v.r),
		...get(Q),
		...set(v.xrow),
		...get(OUT),
		...set(v.orow),
		...BLOCK,
		...LOOP,
		...get(v.r),
		...get(ROWS),
		...GE_U,
		...brIf(1),
		...get(v.xrow),
		...get(K),
		...ADD,
		...set(v.xend),
		...i32(0),
		...set(v.j),
		...BLOCK,
		...LOOP,
		...get(v.j),
		...get(N),
		...GE_U,
		...brIf(1),
		...groups.flatMap((g) => cell(g).flatMap((a) => [...V128_ZERO, ...set(a)])),
		...get(v.xrow),
		...set(v.xp),
		...get(W),
		...get(v.j),
		...get(K),
		...MUL,
		...ADD,
		...set(v.wp),
		...overK,
		...get(WS),
		...get(v.j),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.wsp),
		...get(SUMS),
		...get(v.j),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.sp),
		...groups.flatMap((g) => [
			...get(v.zv),
			...get(v.sp),
			...v128Load(16 * g),
			...I32X4_MUL,
			...set(v.wv),
			...get(v.orow),
			...get(v.j),
			...i32(2),
			...SHL,
			...ADD,
			...d.total(cell(g)),
			...get(v.wv),
			...I32X4_SUB,
			...F32X4_CONVERT,
			...get(v.vs),
			...get(v.wsp),
			...v128Load(16 * g),
			...F32X4_MUL,
			...F32X4_MUL,
			...v128Store(16 * g)
		]),
		...get(v.j),
		...i32(16),
		...ADD,
		...set(v.j),
		...br(0),
		...END,
		...END,
		...get(v.xrow),
		...get(K),
		...ADD,
		...set(v.xrow),
		...get(v.orow),
		...get(N),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.orow),
		...get(v.r),
		...i32(1),
		...ADD,
		...set(v.r),
		...br(0),
		...END,
		...END,
		...END
	];
};
/** i8x16.shuffle picking four float lanes of two vectors: 0…3 of the first, 4…7 of the second. */
const shuffle32 = (...picked) => simd(13, ...picked.flatMap((l) => [
	0,
	1,
	2,
	3
].map((b) => l * 4 + b)));
const scaleAddBody = (() => {
	const { at: v, decl } = frame(5, [
		"p",
		"q",
		"s",
		"rowEnd",
		"end"
	], [], []);
	const [HP, AP, SCALE, ROWS, N] = [
		0,
		1,
		2,
		3,
		4
	];
	return [
		...decl,
		...get(HP),
		...set(v.p),
		...get(AP),
		...set(v.q),
		...get(HP),
		...get(ROWS),
		...get(N),
		...MUL,
		...i32(2),
		...SHL,
		...ADD,
		...set(v.end),
		...BLOCK,
		...LOOP,
		...get(v.p),
		...get(v.end),
		...GE_U,
		...brIf(1),
		...get(SCALE),
		...set(v.s),
		...get(v.p),
		...get(N),
		...i32(2),
		...SHL,
		...ADD,
		...set(v.rowEnd),
		...LOOP,
		...get(v.p),
		...get(v.p),
		...v128Load(0),
		...get(v.s),
		...v128Load(0),
		...get(v.q),
		...v128Load(0),
		...F32X4_MUL,
		...F32X4_ADD,
		...v128Store(0),
		...get(v.p),
		...i32(16),
		...ADD,
		...set(v.p),
		...get(v.q),
		...i32(16),
		...ADD,
		...set(v.q),
		...get(v.s),
		...i32(16),
		...ADD,
		...set(v.s),
		...get(v.p),
		...get(v.rowEnd),
		...LT_U,
		...brIf(0),
		...END,
		...br(0),
		...END,
		...END,
		...END
	];
})();
const rotaryBody = (() => {
	const { at: v, decl } = frame(9, [
		"i",
		"hd",
		"c",
		"row",
		"qp",
		"cp",
		"sp",
		"kp",
		"vp",
		"capB",
		"pos4"
	], [], [
		"a",
		"b",
		"even",
		"odd",
		"cv",
		"sv",
		"r0",
		"r1",
		"sc"
	]);
	const [QKV, COS, SIN, KEYS, VALUES, ROWS, USED, CAP, S] = [
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8
	];
	/** The pairs at qp + offset (8 floats) rotated and scaled: the first of each pair in r0, the second in r1. */
	const rotate = (offset) => [
		...get(v.qp),
		...v128Load(offset),
		...set(v.a),
		...get(v.qp),
		...v128Load(offset + 16),
		...set(v.b),
		...get(v.a),
		...get(v.b),
		...shuffle32(0, 2, 4, 6),
		...set(v.even),
		...get(v.a),
		...get(v.b),
		...shuffle32(1, 3, 5, 7),
		...set(v.odd),
		...get(v.even),
		...get(v.cv),
		...F32X4_MUL,
		...get(v.odd),
		...get(v.sv),
		...F32X4_MUL,
		...F32X4_SUB,
		...get(v.sc),
		...F32X4_MUL,
		...set(v.r0),
		...get(v.even),
		...get(v.sv),
		...F32X4_MUL,
		...get(v.odd),
		...get(v.cv),
		...F32X4_MUL,
		...F32X4_ADD,
		...get(v.sc),
		...F32X4_MUL,
		...set(v.r1)
	];
	return [
		...decl,
		...get(CAP),
		...i32(2),
		...SHL,
		...set(v.capB),
		...get(S),
		...F32X4_SPLAT,
		...set(v.sc),
		...i32(0),
		...set(v.i),
		...get(QKV),
		...set(v.row),
		...BLOCK,
		...LOOP,
		...get(v.i),
		...get(ROWS),
		...GE_U,
		...brIf(1),
		...get(USED),
		...get(v.i),
		...ADD,
		...i32(2),
		...SHL,
		...set(v.pos4),
		...i32(0),
		...set(v.hd),
		...LOOP,
		...get(v.row),
		...get(v.hd),
		...i32(8),
		...SHL,
		...ADD,
		...set(v.qp),
		...get(COS),
		...get(v.i),
		...i32(7),
		...SHL,
		...ADD,
		...set(v.cp),
		...get(SIN),
		...get(v.i),
		...i32(7),
		...SHL,
		...ADD,
		...set(v.sp),
		...get(KEYS),
		...get(v.hd),
		...i32(6),
		...SHL,
		...get(v.capB),
		...MUL,
		...ADD,
		...get(v.pos4),
		...ADD,
		...set(v.kp),
		...i32(0),
		...set(v.c),
		...LOOP,
		...get(v.cp),
		...v128Load(0),
		...set(v.cv),
		...get(v.sp),
		...v128Load(0),
		...set(v.sv),
		...rotate(0),
		...get(v.qp),
		...get(v.r0),
		...get(v.r1),
		...shuffle32(0, 4, 1, 5),
		...v128Store(0),
		...get(v.qp),
		...get(v.r0),
		...get(v.r1),
		...shuffle32(2, 6, 3, 7),
		...v128Store(16),
		...rotate(1024),
		...[
			0,
			1,
			2,
			3
		].flatMap((l) => [v.r0, v.r1].flatMap((r) => [
			...get(v.kp),
			...get(r),
			...lane(l),
			...F32_STORE,
			...get(v.kp),
			...get(v.capB),
			...ADD,
			...set(v.kp)
		])),
		...get(v.qp),
		...i32(32),
		...ADD,
		...set(v.qp),
		...get(v.cp),
		...i32(16),
		...ADD,
		...set(v.cp),
		...get(v.sp),
		...i32(16),
		...ADD,
		...set(v.sp),
		...get(v.c),
		...i32(1),
		...ADD,
		...set(v.c),
		...get(v.c),
		...i32(8),
		...LT_U,
		...brIf(0),
		...END,
		...get(VALUES),
		...get(v.hd),
		...get(CAP),
		...MUL,
		...get(USED),
		...ADD,
		...get(v.i),
		...ADD,
		...i32(8),
		...SHL,
		...ADD,
		...set(v.vp),
		...get(v.row),
		...get(v.hd),
		...i32(8),
		...SHL,
		...ADD,
		...set(v.qp),
		...Array.from({ length: 16 }, (_, j) => [
			...get(v.vp),
			...get(v.qp),
			...v128Load(2048 + 16 * j),
			...v128Store(16 * j)
		]).flat(),
		...get(v.hd),
		...i32(1),
		...ADD,
		...set(v.hd),
		...get(v.hd),
		...i32(4),
		...LT_U,
		...brIf(0),
		...END,
		...get(v.row),
		...i32(3072),
		...ADD,
		...set(v.row),
		...get(v.i),
		...i32(1),
		...ADD,
		...set(v.i),
		...br(0),
		...END,
		...END,
		...END
	];
})();
const matvec8rBody = (() => {
	const { at: v, decl } = frame(9, [
		"r",
		"wp",
		"lp",
		"hp",
		"lend",
		"sp",
		"op",
		"sump"
	], [], [
		"l0",
		"l1",
		"l2",
		"l3",
		"h0",
		"h1",
		"h2",
		"h3",
		"w"
	]);
	const [TBL, SCALES, ROWS, HH, XL, XH, XS, SUMS, OUTP] = [
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8
	];
	const ls = [
		v.l0,
		v.l1,
		v.l2,
		v.l3
	];
	const hs = [
		v.h0,
		v.h1,
		v.h2,
		v.h3
	];
	/** The four int32 lanes of the sums `a` added up, on the stack. */
	const total = (a) => [
		...get(a[0]),
		...get(a[1]),
		...I32X4_ADD,
		...get(a[2]),
		...get(a[3]),
		...I32X4_ADD,
		...I32X4_ADD,
		...set(v.w),
		...get(v.w),
		...ilane(0),
		...get(v.w),
		...ilane(1),
		...ADD,
		...get(v.w),
		...ilane(2),
		...ADD,
		...get(v.w),
		...ilane(3),
		...ADD
	];
	return [
		...decl,
		...get(TBL),
		...set(v.wp),
		...get(SCALES),
		...set(v.sp),
		...get(SUMS),
		...set(v.sump),
		...get(OUTP),
		...set(v.op),
		...get(XL),
		...get(HH),
		...ADD,
		...set(v.lend),
		...i32(0),
		...set(v.r),
		...BLOCK,
		...LOOP,
		...get(v.r),
		...get(ROWS),
		...GE_U,
		...brIf(1),
		...[...ls, ...hs].flatMap((a) => [...V128_ZERO, ...set(a)]),
		...get(XL),
		...set(v.lp),
		...get(XH),
		...set(v.hp),
		...LOOP,
		...[
			0,
			1,
			2,
			3
		].flatMap((j) => [
			...get(v.wp),
			...v128Load(16 * j),
			...set(v.w),
			...get(v.w),
			...get(v.lp),
			...v128Load(16 * j),
			...get(ls[j]),
			...RDOT,
			...set(ls[j]),
			...get(v.w),
			...get(v.hp),
			...v128Load(16 * j),
			...get(hs[j]),
			...RDOT,
			...set(hs[j])
		]),
		...get(v.wp),
		...i32(64),
		...ADD,
		...set(v.wp),
		...get(v.lp),
		...i32(64),
		...ADD,
		...set(v.lp),
		...get(v.hp),
		...i32(64),
		...ADD,
		...set(v.hp),
		...get(v.lp),
		...get(v.lend),
		...LT_U,
		...brIf(0),
		...END,
		...get(v.op),
		...total(hs),
		...i32(7),
		...SHL,
		...total(ls),
		...ADD,
		...get(v.sump),
		...I32_LOAD,
		...i32(13),
		...SHL,
		...I32_SUB,
		178,
		...get(v.sp),
		42,
		2,
		0,
		148,
		...get(XS),
		148,
		...F32_STORE,
		...get(v.op),
		...i32(4),
		...ADD,
		...set(v.op),
		...get(v.sp),
		...i32(4),
		...ADD,
		...set(v.sp),
		...get(v.sump),
		...i32(4),
		...ADD,
		...set(v.sump),
		...get(v.r),
		...i32(1),
		...ADD,
		...set(v.r),
		...br(0),
		...END,
		...END,
		...END
	];
})();
const fnType = (params) => [
	96,
	...vec(new Array(params).fill([I32])),
	...vec([])
];
const sig = (params, results) => [
	96,
	...vec(params.map((t) => [t])),
	...vec(results.map((t) => [t]))
];
/**
* The module: imports its memory (env.memory; shared, for threads: pool.ts), exports matvec,
* qgemv, sgemm, softmax, gelu, qlinear, silu_mul, qgemm, quant16, matvec8, for the byte
* kernels quant8, qgemm8, qlinear8, and for the codec scale_add and rotary. With relaxed SIMD
* ('rdot7', 'rdot8'), sgemm multiplies and adds in one instruction, and there is matvec8r.
*/
const moduleBytes = (shared, kernel) => {
	const bytes = kernel !== "dot16";
	const relaxed = kernel.startsWith("rdot");
	const names = [
		"matvec",
		"qgemv",
		"sgemm",
		"softmax",
		"gelu",
		"qlinear",
		"silu_mul",
		"qgemm",
		"quant16",
		"matvec8",
		...bytes ? [
			"quant8",
			"qgemm8",
			"qlinear8"
		] : [],
		"scale_add",
		"rotary",
		...relaxed ? ["matvec8r"] : []
	];
	const bodies = [
		matvecBody,
		qgemvBody,
		sgemmBodyOf(relaxed),
		softmaxBody,
		geluBody,
		qlinearBody,
		siluBody,
		qgemmBody,
		quant16Body,
		matvec8Body,
		...bytes ? [
			quant8Body(biased(kernel)),
			qgemm8Body(kernel),
			qlinear8Body(kernel)
		] : [],
		scaleAddBody,
		rotaryBody,
		...relaxed ? [matvec8rBody] : []
	];
	return Uint8Array.from([
		...[
			0,
			97,
			115,
			109,
			1,
			0,
			0,
			0
		],
		...section(1, vec([
			fnType(5),
			fnType(6),
			fnType(9),
			fnType(4),
			fnType(2),
			fnType(3),
			sig([
				I32,
				I32,
				I32,
				I32,
				I32,
				F32,
				I32,
				I32,
				I32
			], []),
			sig([
				I32,
				I32,
				I32
			], [F32]),
			sig([
				I32,
				I32,
				I32,
				I32
			], [F32]),
			sig([
				I32,
				I32,
				I32,
				I32,
				I32,
				F32,
				I32,
				I32,
				I32,
				I32,
				I32
			], []),
			fnType(10),
			sig([
				I32,
				I32,
				I32,
				I32,
				I32,
				F32,
				I32
			], []),
			sig([
				I32,
				I32,
				I32,
				I32,
				I32,
				I32,
				I32,
				I32,
				F32
			], []),
			sig([
				I32,
				I32,
				I32,
				I32,
				I32,
				I32,
				F32,
				I32,
				I32
			], [])
		])),
		...section(2, vec([[
			...str("env"),
			...str("memory"),
			2,
			...shared ? [
				3,
				1,
				...uleb(65536)
			] : [0, 1]
		]])),
		...section(3, vec([
			[1],
			[0],
			[2],
			[3],
			[4],
			[2],
			[5],
			[6],
			[7],
			[11],
			...bytes ? [
				[8],
				[9],
				[10]
			] : [],
			[0],
			[12],
			...relaxed ? [[13]] : []
		])),
		...section(7, vec(names.map((name, i) => [
			...str(name),
			0,
			i
		]))),
		...section(10, vec(bodies.map((b) => [...uleb(b.length), ...b])))
	]);
};
/** Whether this browser has relaxed SIMD (the module with its kernels validates). */
const RELAXED_SIMD = (() => {
	try {
		return WebAssembly.validate(moduleBytes(false, "rdot7"));
	} catch {
		return false;
	}
})();
/** A module of one function `f` and no memory, run once with `args`: null if it will not compile. */
function probe(params, body, args) {
	try {
		const bytes = Uint8Array.from([
			...[
				0,
				97,
				115,
				109,
				1,
				0,
				0,
				0
			],
			...section(1, vec([sig(params, [I32])])),
			...section(3, vec([[0]])),
			...section(7, vec([[
				...str("f"),
				0,
				0
			]])),
			...section(10, vec([[
				...uleb(body.length + 2),
				0,
				...body,
				...END
			]]))
		]);
		const f = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.f;
		return f(...args);
	} catch {
		return null;
	}
}
/**
* Whether this is an ARM CPU, where 'extmul' takes fewer instructions than 'dot16' (x86 is
* the other way round): by the sign of the NaN that 0 / 0 gives, which WebAssembly leaves to
* the hardware: set on x86, clear on ARM (and on what else there is: any kernel is right).
*/
function onArm() {
	const nan = probe([F32, F32], [
		...get(0),
		...get(1),
		...F32_DIV,
		188
	], [0, 0]);
	return nan !== null && nan >= 0;
}
/**
* Whether the relaxed dot product takes its second operand as signed int8 here (ARM), not
* only as 0…127 (x86 reads it unsigned): asked of values at the ends of the range. Not of
* −128 times −128, which is left out of what 'rdot8' computes (int8KernelFor).
*/
function signedDot() {
	const body = [
		...get(0),
		...I8X16_SPLAT,
		...get(1),
		...I8X16_SPLAT,
		...V128_ZERO,
		...RDOT,
		...ilane(0)
	];
	return [
		[127, -128],
		[-127, -128],
		[-127, 127],
		[-1, -1],
		[100, -100],
		[3, 5]
	].every(([a, b]) => probe([I32, I32], body, [a, b]) === 4 * a * b);
}
let best = null;
const probed = () => best ??= {
	plain: onArm() ? "extmul2" : "dot16",
	signed: RELAXED_SIMD && signedDot(),
	relaxed: !RELAXED_SIMD ? null : signedDot() ? "rdot8" : "rdot7"
};
/** The fastest int8 kernel of this browser and CPU; with `relaxed` false, the fastest without relaxed SIMD. */
function bestInt8Kernel(relaxed = true) {
	const b = probed();
	return relaxed && b.relaxed || b.plain;
}
/** Whether `kernel` gives the right sums here: the relaxed ones need relaxed SIMD, 'rdot8' a signed dot product. */
function runsInt8Kernel(kernel) {
	return kernel === "dot16" || kernel === "extmul" || kernel === "extmul2" || RELAXED_SIMD && (kernel === "rdot7" || probed().signed);
}
const compiled = /* @__PURE__ */ new Map();
/** The kernels' module, compiled once: for a shared memory or not, for an int8 kernel. */
function simdModule(shared = false, kernel = "dot16") {
	const key = `${shared}${kernel}`;
	let m = compiled.get(key);
	if (!m) compiled.set(key, m = new WebAssembly.Module(moduleBytes(shared, kernel)));
	return m;
}
const PAGE = 65536;
let chosen = null;
/** The int8 kernel of arenas made in this worker: the fastest here, unless another was asked for. */
function defaultInt8Kernel() {
	return chosen ?? bestInt8Kernel();
}
/**
* The kernel of arenas made from now on in this worker: `kernel` if it runs here (else the
* fastest, as with no argument). All give the same results: a choice is for comparing speeds.
*/
function useInt8Kernel(kernel) {
	chosen = kernel && runsInt8Kernel(kernel) ? kernel : null;
}
/** Relaxed SIMD or not for arenas made from now on: false runs the fastest kernel without it, as browsers that lack it do. */
function useRelaxedSimd(on) {
	chosen = on ? null : bestInt8Kernel(false);
}
/**
* The kernel for an arena of these int8 weights: `kernel` (default: this worker's), but not
* 'rdot8' or 'extmul2' if a weight is −128 (see above: 'rdot7' or 'extmul' then, which take
* any weight).
*/
function int8KernelFor(weights, kernel = defaultInt8Kernel()) {
	return anyWeights(kernel) !== kernel && weights.some((w) => w.includes(-128)) ? anyWeights(kernel) : kernel;
}
/**
* Arrays in one WebAssembly memory, and the kernels over them. Sized once: the memory never
* grows, so the arrays stay valid.
*/
var SimdArena = class {
	memory;
	/** How the int8 products are computed (the weights are laid out for it). */
	kernel;
	/** The inputs of the byte kernels are stored minus this (128 or 0). */
	bias;
	threads = null;
	runMatvec;
	runQgemv;
	runSgemm;
	runSoftmax;
	runGelu;
	runQlinear;
	runSilu;
	runQgemm;
	runQuant16;
	runMatvec8;
	runMatvec8r;
	runScaleAdd;
	runRotary;
	x16;
	runQuant8;
	runQgemm8;
	runQlinear8;
	at = 0;
	end;
	vec;
	out;
	xPairs;
	qOut;
	/** Room for `bytes` of arrays (each aligned to 16 bytes: count 16 more each), plus scratch. */
	constructor(bytes, { h = 0, maxRows = 0, maxK = 0, maxN = 0, shared = false, kernel = defaultInt8Kernel() } = {}) {
		if (h % 16) throw new Error("simd: h must be a multiple of 16");
		this.end = bytes + (h + maxRows + maxN) * 4 + maxK * 8 + h * 2 + 80;
		const pages = Math.ceil(this.end / PAGE);
		this.memory = new WebAssembly.Memory({
			initial: pages,
			maximum: pages,
			shared
		});
		this.kernel = kernel;
		this.bias = biased(kernel) ? 128 : 0;
		const bytesKernel = kernel !== "dot16";
		const instance = new WebAssembly.Instance(simdModule(shared, kernel), { env: { memory: this.memory } });
		this.runMatvec = instance.exports.matvec;
		this.runQgemv = instance.exports.qgemv;
		this.runSgemm = instance.exports.sgemm;
		this.runSoftmax = instance.exports.softmax;
		this.runGelu = instance.exports.gelu;
		this.runQlinear = instance.exports.qlinear;
		this.runSilu = instance.exports.silu_mul;
		this.runQgemm = instance.exports.qgemm;
		this.runQuant16 = instance.exports.quant16;
		this.runMatvec8 = instance.exports.matvec8;
		this.runMatvec8r = instance.exports.matvec8r ?? null;
		this.runScaleAdd = instance.exports.scale_add;
		this.runRotary = instance.exports.rotary;
		this.runQuant8 = bytesKernel ? instance.exports.quant8 : null;
		this.runQgemm8 = bytesKernel ? instance.exports.qgemm8 : null;
		this.runQlinear8 = bytesKernel ? instance.exports.qlinear8 : null;
		this.vec = this.alloc(h);
		this.out = this.alloc(maxRows);
		this.xPairs = new Int16Array(this.memory.buffer, this.bytes(maxK * 8), maxK * 4);
		this.qOut = new Int32Array(this.memory.buffer, this.bytes(maxN * 4), maxN);
		this.x16 = new Int16Array(this.memory.buffer, this.bytes(h * 2), h);
	}
	/** The offset of `length` bytes of the memory, 16-aligned. */
	bytes(length) {
		const at = Math.ceil(this.at / 16) * 16;
		if (at + length > this.end) throw new Error("simd: arena full");
		this.at = at + length;
		return at;
	}
	/** A zeroed array of `length` floats in the arena. */
	alloc(length) {
		return new Float32Array(this.memory.buffer, this.bytes(length * 4), length);
	}
	/** A zeroed array of `length` int16 in the arena. */
	allocInt16(length) {
		return new Int16Array(this.memory.buffer, this.bytes(length * 2), length);
	}
	/** A zeroed array of `length` int32 in the arena. */
	allocInt32(length) {
		return new Int32Array(this.memory.buffer, this.bytes(length * 4), length);
	}
	/** A zeroed array of `length` int8 in the arena. */
	allocInt8(length) {
		return new Int8Array(this.memory.buffer, this.bytes(length), length);
	}
	/**
	* Same as model.ts matvec, with rows `stride` floats apart (default H, i.e. contiguous);
	* `table` must be an array of this arena, H a multiple of 16. The results go to `out` from
	* `oo` on. A `vec` or an `out` of this arena is read or written where it is (not copied).
	*/
	matvec(table, base, rows, H, vec, vo, out, stride = H, oo = 0) {
		if (table.buffer !== this.memory.buffer) throw new Error("simd: table outside the arena");
		if (H % 16 || vo + H > vec.length || oo + rows > out.length) throw new Error("simd: sizes");
		const inPlace = vec.buffer === this.memory.buffer;
		const direct = out.buffer === this.memory.buffer;
		if (!inPlace && H > this.vec.length || !direct && rows > this.out.length) throw new Error("simd: sizes");
		if (!inPlace) this.vec.set(vec.subarray(vo, vo + H));
		this.runMatvec(table.byteOffset + base * 4, rows, H, inPlace ? vec.byteOffset + vo * 4 : this.vec.byteOffset, direct ? out.byteOffset + oo * 4 : this.out.byteOffset, stride * 4);
		if (!direct) out.set(this.out.subarray(0, rows), oo);
	}
	/**
	* matvec against an int8 table (rows of H int8 and a scale per row, model.ts EmbeddingRows,
	* in this arena): out[r] = row (base + r) · vec[vo…vo+H), the vector quantized to 14 bits.
	* With relaxed SIMD and the rows' sums of weights (`sums`, in this arena), by its dot
	* product (matvec8r): the same results, bit for bit.
	*/
	matvec8(table, base, rows, H, vec, vo, out) {
		const q = table.int8;
		const scales = table.scales;
		if (!q || !scales || q.buffer !== this.memory.buffer || scales.buffer !== this.memory.buffer) throw new Error("simd: int8 table outside the arena");
		if (H % 16 || H > this.x16.length || H > 2048 || rows > this.out.length || (base + rows) * H > q.length) throw new Error("simd: sizes");
		let max = 0;
		for (let i = vo; i < vo + H; i++) max = Math.max(max, Math.abs(vec[i]));
		const xs = Math.fround(max / 8191) || 1;
		const sums = table.sums;
		if (this.runMatvec8r && sums && sums.buffer === this.memory.buffer && H % 64 === 0) {
			const parts = new Uint8Array(this.memory.buffer, this.x16.byteOffset, 2 * H);
			for (let i = 0; i < H; i++) {
				const x = Math.round(vec[vo + i] / xs);
				parts[i] = x & 127;
				parts[H + i] = (x >> 7) + 64;
			}
			this.runMatvec8r(q.byteOffset + base * H, scales.byteOffset + base * 4, rows, H, parts.byteOffset, parts.byteOffset + H, xs, sums.byteOffset + base * 4, this.out.byteOffset);
		} else {
			const x = this.x16;
			for (let i = 0; i < H; i++) x[i] = Math.round(vec[vo + i] / xs);
			this.runMatvec8(q.byteOffset + base * H, scales.byteOffset + base * 4, rows, H, x.byteOffset, xs, this.out.byteOffset);
		}
		out.set(this.out.subarray(0, rows));
	}
	/**
	* `w` (k × n int8, row-major, as ONNX stores a MatMul's B) laid out for the int8 kernel, in
	* the arena. For 'dot16': per group of 4 columns, per 4 rows, 16 bytes: the (row, row + 1)
	* pairs of the 4 columns then the (row + 2, row + 3) pairs. For the byte kernels: per block
	* of 16 columns, per 4 rows, 64 bytes: each column's 4 rows in turn.
	*/
	packInt8(w, k, n) {
		if (k % 4 || n % 16) throw new Error("simd: int8 weights need k % 4 == 0 and n % 16 == 0");
		const out = this.allocInt8(k * n);
		let at = 0;
		if (this.runQgemm8) {
			for (let b = 0; b < n; b += 16) for (let r = 0; r < k; r += 4) for (let c = b; c < b + 16; c++) for (let rr = r; rr < r + 4; rr++) out[at++] = w[rr * n + c];
			return out;
		}
		for (let g = 0; g < n; g += 4) for (let r = 0; r < k; r += 4) for (const rr of [r, r + 2]) for (let c = g; c < g + 4; c++) {
			out[at++] = w[rr * n + c];
			out[at++] = w[(rr + 1) * n + c];
		}
		return out;
	}
	/** For the byte kernels, each column's sum of `w` (k × n, row-major) in the arena; else null. */
	columnSums(w, k, n) {
		if (!this.runQgemm8) return null;
		const sums = new Int32Array(this.memory.buffer, this.bytes(n * 4), n);
		for (let r = 0; r < k; r++) for (let c = 0; c < n; c++) sums[c] += w[r * n + c];
		return sums;
	}
	/**
	* out[j] = Σ_i x[i]·w[i][j] (exact, int32) for one row `x` of k int16 values (|x| < 2^15,
	* so that two products fit an int32) and `w` packed by packInt8 (k × n).
	*/
	qgemv(x, w, k, n, out) {
		if (this.kernel !== "dot16") throw new Error("simd: qgemv is for the 'dot16' layout");
		if (w.buffer !== this.memory.buffer) throw new Error("simd: weights outside the arena");
		if (k * 4 > this.xPairs.length || n > this.qOut.length || w.length !== k * n) throw new Error("simd: sizes");
		const p = this.xPairs;
		for (let i = 0; i < k; i += 2) {
			const at = i * 4;
			p[at] = p[at + 2] = p[at + 4] = p[at + 6] = x[i];
			p[at + 1] = p[at + 3] = p[at + 5] = p[at + 7] = x[i + 1];
		}
		this.runQgemv(p.byteOffset, w.byteOffset, this.qOut.byteOffset, k, n / 16);
		out.set(this.qOut.subarray(0, n));
	}
	own(...arrays) {
		for (const x of arrays) if (x.buffer !== this.memory.buffer) throw new Error("simd: array outside the arena");
	}
	/**
	* c = a · b, fp32: m × k times k × n, rows `lda`, `ldb`, `ldc` floats apart; `a`, `b`, `c`
	* views of this arena starting at their first element. m % 4 == 0, n % 16 == 0.
	*/
	sgemm(m, k, n, a, lda, b, ldb, c, ldc) {
		this.own(a, b, c);
		if (m % 4 || n % 16) throw new Error("simd: sgemm needs m % 4 == 0 and n % 16 == 0");
		if (m && n && k) this.runSgemm(a.byteOffset, b.byteOffset, c.byteOffset, m, k, n, lda * 4, ldb * 4, ldc * 4);
	}
	/** Softmax of each of `rows` rows of n floats (n % 4 == 0), `ld` floats apart, in place. */
	softmax(x, rows, n, ld) {
		this.own(x);
		if (n % 4) throw new Error("simd: softmax needs n % 4 == 0");
		this.runSoftmax(x.byteOffset, rows, n, ld * 4);
	}
	/**
	* out (rows × n) = int8(x) · w: x (rows × k) quantized at once (DynamicQuantizeLinear), w
	* packed by packInt8 (k × n, one scale per column in `scale`), as layers.ts int8Linear.
	* All in this arena; k % 4 == 0, n % 16 == 0.
	*/
	qlinear(x, rows, L, out) {
		this.own(x, out, L.scale);
		if (L.w.buffer !== this.memory.buffer) throw new Error("simd: weights outside the arena");
		if (L.k % 4 || L.n % 16 || L.n > this.qOut.length) throw new Error("simd: qlinear sizes");
		if (this.runQlinear8) {
			if (rows * L.k % 16) throw new Error("simd: qlinear8 needs rows · k % 16 == 0");
			if (!L.sums || rows * L.k > this.xPairs.byteLength) throw new Error("simd: qlinear sizes");
			this.runQlinear8(x.byteOffset, rows, L.k, L.w.byteOffset, L.n, L.scale.byteOffset, L.sums.byteOffset, out.byteOffset, this.xPairs.byteOffset, this.qOut.byteOffset);
			return;
		}
		if (L.k * 4 > this.xPairs.length) throw new Error("simd: qlinear sizes");
		this.runQlinear(x.byteOffset, rows, L.k, L.w.byteOffset, L.n, L.scale.byteOffset, out.byteOffset, this.xPairs.byteOffset, this.qOut.byteOffset);
	}
	/**
	* DynamicQuantizeLinear of `count` floats of `x` (count % 8 == 0) into `q`, minus their zero
	* point (as quantize in layers.ts); returns the scale. Both in this arena.
	*/
	quant16(x, count, q) {
		this.own(x);
		if (q.buffer !== this.memory.buffer) throw new Error("simd: array outside the arena");
		if (count % 8 || count > x.length || count > q.length) throw new Error("simd: quant16 sizes");
		return this.runQuant16(x.byteOffset, count, q.byteOffset);
	}
	/**
	* int8(x): `rows` rows of k floats quantized at once (DynamicQuantizeLinear) into `q`, for
	* qgemm; rows up to `padded` hold zeros (after the zero point is taken out). `q` holds
	* padded × k int16 (the byte kernels write bytes there: half of it).
	*/
	quantRows(x, rows, k, padded, q) {
		this.own(x);
		if (q.buffer !== this.memory.buffer) throw new Error("simd: array outside the arena");
		const count = rows * k;
		if (k % 4 || count % 16 || count > x.length || padded * k > q.length || padded < rows) throw new Error("simd: quantRows sizes");
		if (this.runQuant8) {
			const scale = this.runQuant8(x.byteOffset, count, q.byteOffset, this.qOut.byteOffset);
			const zp = this.qOut[0];
			new Uint8Array(q.buffer, q.byteOffset, padded * k).fill(zp ^ this.bias, count);
			return {
				scale,
				zp: zp - this.bias
			};
		}
		const scale = this.runQuant16(x.byteOffset, count, q.byteOffset);
		q.fill(0, count, padded * k);
		return {
			scale,
			zp: 0
		};
	}
	/**
	* out (rows × n, rows `ldo` floats apart) = int8(x) · w, scaled back: rows [from, from +
	* rows) of quantRows' `q`, as qlinear computes them, many rows at once. rows % 4 == 0.
	*/
	qgemm(q, rows, L, x, out, ldo = L.n, from = 0) {
		this.own(out, L.scale);
		if (q.buffer !== this.memory.buffer || L.w.buffer !== this.memory.buffer) throw new Error("simd: array outside the arena");
		if (rows % 4 || L.k % 4 || L.n % 8 || (from + rows) * L.k > q.length || out.length < (rows - 1) * ldo + L.n) throw new Error("simd: qgemm sizes");
		if (!rows) return;
		const pool = this.threads && L.n >= 128 * this.threads.threads ? this.threads : null;
		if (this.runQgemm8) {
			if (!L.sums) throw new Error("simd: no column sums");
			const args = [
				q.byteOffset + from * L.k,
				rows,
				L.k,
				L.w.byteOffset,
				L.n,
				x.scale,
				x.zp,
				L.scale.byteOffset,
				L.sums.byteOffset,
				out.byteOffset,
				ldo * 4
			];
			if (pool) pool.qgemm(true, args);
			else this.runQgemm8(...args);
			return;
		}
		const args = [
			q.byteOffset + from * L.k * 2,
			rows,
			L.k,
			L.w.byteOffset,
			L.n,
			x.scale,
			L.scale.byteOffset,
			out.byteOffset,
			ldo * 4
		];
		if (pool) pool.qgemm(false, args);
		else this.runQgemm(...args);
	}
	/** qgemm on several threads from now on (a pool over this arena's memory, which must be shared). */
	useThreads(runner) {
		this.threads = runner;
	}
	/** dst[j] = silu(src[j]) · src[n + j] for j < n (n % 4 == 0). */
	siluMul(src, n, dst) {
		this.own(src, dst);
		if (n % 4) throw new Error("simd: silu_mul needs n % 4 == 0");
		this.runSilu(src.byteOffset, n, dst.byteOffset);
	}
	/** h (rows × n) += scale (n floats) · a (rows × n): a multiply then an add for each float, each rounded (n % 4 == 0). */
	scaleAdd(h, a, scale, rows, n) {
		this.own(h, a, scale);
		if (n % 4 || scale.length < n || h.length < rows * n || a.length < rows * n) throw new Error("simd: scaleAdd sizes");
		this.runScaleAdd(h.byteOffset, a.byteOffset, scale.byteOffset, rows, n);
	}
	/**
	* The codec's attention inputs for `rows` new positions (4 heads of 64; moss.ts): `qkv`
	* rows of q | k | v; `cos`, `sin` 32 a row. q's pairs rotated and scaled by `s` in place;
	* k's into `keys` ([head][dimension][cap]) at position used + row; v into `values`
	* ([head][cap][64]). Float for float what the JavaScript loop computed.
	*/
	rotary(qkv, cos, sin, keys, values, rows, used, cap, s) {
		this.own(qkv, cos, sin, keys, values);
		if (qkv.length < rows * 768 || cos.length < rows * 32 || sin.length < rows * 32 || used + rows > cap || keys.length < 256 * cap || values.length < 256 * cap) throw new Error("simd: rotary sizes");
		this.runRotary(qkv.byteOffset, cos.byteOffset, sin.byteOffset, keys.byteOffset, values.byteOffset, rows, used, cap, s);
	}
	/** x · (1 + erf(x / √2)) / 2 for n floats (n % 4 == 0), in place. */
	gelu(x, n) {
		this.own(x);
		if (n % 4) throw new Error("simd: gelu needs n % 4 == 0");
		this.runGelu(x.byteOffset, n);
	}
};
export { useInt8Kernel as a, simdModule as i, defaultInt8Kernel as n, useRelaxedSimd as o, int8KernelFor as r, SimdArena as t };
