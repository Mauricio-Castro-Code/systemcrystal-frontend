import { execFileSync } from 'node:child_process';

const { VERCEL_ENV, VERCEL_GIT_COMMIT_REF } = process.env;
const staging = VERCEL_ENV === 'preview' && VERCEL_GIT_COMMIT_REF === 'staging';
const production = VERCEL_ENV === 'production' && VERCEL_GIT_COMMIT_REF === 'main';

if (!staging && !production) {
  throw new Error('Crystal requiere staging en Preview o main en Production.');
}

const configuration = staging ? 'production,staging' : 'production';
execFileSync('npm', ['run', 'build', '--', '--configuration', configuration], {
  stdio: 'inherit',
});
