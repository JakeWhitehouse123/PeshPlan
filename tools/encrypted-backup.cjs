const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createWriteStream } = require('node:fs');
const { realpath, rename, unlink } = require('node:fs/promises');
const { isAbsolute, join, relative, resolve, sep } = require('node:path');
const { pipeline } = require('node:stream/promises');

function start(command, args, stdio) {
  const child = spawn(command, args, { stdio, windowsHide: true });
  const done = new Promise((complete, fail) => {
    child.once('error', () => fail(new Error(`Could not start ${command}`)));
    child.once('close', status => {
      if (status === 0) complete();
      else fail(new Error(`${command} exited with status ${status}`));
    });
  });
  return { child, done };
}

async function backup() {
  const [service, recipient, directory] = process.argv.slice(2);
  if (!/^[A-Za-z0-9_-]+$/.test(service || '') || !/^age1[0-9a-z]{50,70}$|^age1pq1[0-9a-z]{100,4096}$/.test(recipient || '') || !directory) {
    throw new Error('Usage: node tools/encrypted-backup.cjs <pg-service-name> <age-public-key> <private-output-directory>');
  }
  if (!process.env.PGSERVICEFILE) throw new Error('Set PGSERVICEFILE to your private PostgreSQL service file first');

  const repo = await realpath(resolve(__dirname, '..'));
  const output = await realpath(directory);
  const fromRepo = relative(repo, output);
  if (!fromRepo || !(fromRepo === '..' || fromRepo.startsWith('..' + sep) || isAbsolute(fromRepo))) {
    throw new Error('The backup directory must be outside the source checkout');
  }

  const name = `peshplan-${new Date().toISOString().replaceAll(/[:.]/g, '-')}-${randomUUID()}.dump.age`;
  const partial = join(output, name + '.partial');
  const result = join(output, name);
  const dump = start('pg_dump', ['--no-password', '--format=custom', '--schema=public', '--schema=auth', '--dbname=service=' + service], ['ignore', 'pipe', 'ignore']);
  const age = start('age', ['--encrypt', '--recipient', recipient], ['pipe', 'pipe', 'ignore']);
  const work = [dump.done, age.done, pipeline(dump.child.stdout, age.child.stdin),
    pipeline(age.child.stdout, createWriteStream(partial, { flags: 'wx', mode: 0o600 }))];
  try {
    await Promise.all(work);
    await rename(partial, result);
    console.log(result);
  } catch (error) {
    dump.child.kill();
    age.child.kill();
    await Promise.allSettled(work);
    await unlink(partial).catch(() => {});
    throw error;
  }
}

backup().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
