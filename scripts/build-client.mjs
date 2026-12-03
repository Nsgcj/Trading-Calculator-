import {build} from 'esbuild';
await build({
 stdin:{contents:"export {login, logout, getUser, handleAuthCallback, acceptInvite, requestPasswordRecovery, recoverPassword, updateUser} from '@netlify/identity';",resolveDir:process.cwd(),sourcefile:'riskdesk-identity.mjs'},
 bundle:true,platform:'browser',format:'esm',outfile:'public/vendor/identity.mjs',minify:true,legalComments:'none',
});
