#!/usr/bin/env node
// CI smoke test: the system secret store of this machine must round-trip a secret with awkward characters.
// Needs `npm run build` first. Exits 1 on any difference.
const { secretStore } = require('../dist/lib/secretStore.js');

const store = secretStore();
if (!store) { console.log('no secret store on this machine'); process.exit(0); }
const name = 'ci-selftest.password';
const value = 'p@ss "w0rd" $HOME \\ çã #1';
store.set(name, value);
if (store.get(name) !== value) throw new Error('the secret did not round-trip');
store.remove(name);
if (store.get(name) !== undefined) throw new Error('the secret is still there after remove');
console.log('secret store ok:', store.label);
