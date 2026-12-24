// SPDX-License-Identifier: AGPL-3.0-only
// Workers have a global `crypto` (WebCrypto). Node 20+ has it too; Node 18 only under node:crypto. Imported first by
// every test so the sources run unchanged on either.
import { webcrypto } from "node:crypto";

if (!globalThis.crypto || !globalThis.crypto.subtle) globalThis.crypto = webcrypto;
