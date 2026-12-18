// Build applicatif seul (sans le site vitrine, deploye separement).
process.env.MONOMORY_APP_ONLY = '1';
const { build } = await import('vite');
await build();
