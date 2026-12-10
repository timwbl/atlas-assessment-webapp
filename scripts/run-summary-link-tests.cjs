const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-summary-links-'));
try {
 execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'lib/summaryLinks.ts','--strict','--module','commonjs','--moduleResolution','node','--target','es2020','--outDir',directory,'--esModuleInterop','--skipLibCheck','--noEmit','false'],{stdio:'inherit'});
 execFileSync(process.execPath,[path.join(__dirname,'summary-link-test.cjs'),directory],{stdio:'inherit'});
} finally {fs.rmSync(directory,{recursive:true,force:true});}
