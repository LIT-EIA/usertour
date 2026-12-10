import { Logger } from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const logger = new Logger('PasswordBlocklist');

let blocklist: Set<string> | null = null;

function loadBlocklist(): Set<string> {
  if (blocklist) {
    return blocklist;
  }

  const filePath = join(__dirname, 'data', 'blocklist.json');

  if (!existsSync(filePath)) {
    logger.warn('Password blocklist not found. Breached-password validation is disabled.');

    blocklist = new Set();

    return blocklist;
  }

  try {
    const data = JSON.parse(readFileSync(filePath, 'utf8'));

    blocklist = new Set(
      (Array.isArray(data) ? data : [])
        .map((password) => String(password).trim().toLowerCase())
        .filter(Boolean),
    );

    logger.log(`Loaded ${blocklist.size} breached/common passwords from blocklist.`);

    return blocklist;
  } catch (error) {
    logger.error(
      'Failed to load password blocklist. Breached-password validation is disabled.',
      error,
    );

    blocklist = new Set();

    return blocklist;
  }
}

export function isBlockedPassword(password: string): boolean {
  return loadBlocklist().has(password.trim().toLowerCase());
}
