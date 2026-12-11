// The laws of a file run at the same time under plain vitest run (HK-5).
export default { test: { sequence: { concurrent: true } } };
