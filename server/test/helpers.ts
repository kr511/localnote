import request from 'supertest';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import type { FakeUpstream } from './fake-upstream.js';

export function setup(up: FakeUpstream) {
  const db = openDb(':memory:');
  const app = createApp(db, up.sources);
  return { db, app, api: request(app) };
}
