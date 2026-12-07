#!/usr/bin/env node
// Dependency-free validator for Widget Spec v0.
// Usage: node tools/validate.mjs examples/*.json

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const MAX_BYTES = 2048;
const STYLES = new Set(['large', 'headline', 'caption', 'footnote']);
const THEMES = new Set(['system', 'dark', 'light']);
const BLOCKS = new Set([
  'text',
  'metric',
  'progress',
  'list',
  'iconRow',
  'image',
  'divider',
]);
const CONTROL = /[\u0000-\u001f\u007f]/;

function plain(value, field, max, errors, min = 0) {
  if (typeof value !== 'string') {
    errors.push(`${field} must be a string`);
    return;
  }
  if (value.length < Math.max(min, 1)) {
    errors.push(`${field} must not be empty`);
  }
  if (value.length > max) {
    errors.push(`${field} is ${value.length} chars, max ${max}`);
  }
  if (CONTROL.test(value)) {
    errors.push(`${field} contains control characters`);
  }
}

function checkBlock(block, index, errors, warnings) {
  const at = `blocks[${index}]`;
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    errors.push(`${at} must be an object`);
    return;
  }
  if (!BLOCKS.has(block.type)) {
    warnings.push(`${at} has unknown type ${JSON.stringify(block.type)}; it will be dropped`);
    return;
  }

  switch (block.type) {
    case 'text':
      plain(block.text, `${at}.text`, 40, errors, 1);
      if (block.style !== undefined && !STYLES.has(block.style)) {
        errors.push(`${at}.style must be one of ${[...STYLES].join(', ')}`);
      }
      break;
    case 'metric':
      plain(block.value, `${at}.value`, 6, errors, 1);
      if (block.unit !== undefined) plain(block.unit, `${at}.unit`, 8, errors);
      if (block.label !== undefined) plain(block.label, `${at}.label`, 20, errors);
      break;
    case 'progress':
      if (typeof block.value !== 'number' || Number.isNaN(block.value)) {
        errors.push(`${at}.value must be a number`);
      } else if (block.value < 0 || block.value > 1) {
        errors.push(`${at}.value must be between 0 and 1`);
      }
      if (block.label !== undefined) plain(block.label, `${at}.label`, 12, errors);
      break;
    case 'list':
      if (!Array.isArray(block.items) || block.items.length < 1 || block.items.length > 5) {
        errors.push(`${at}.items must have 1–5 entries`);
        break;
      }
      block.items.forEach((item, i) => {
        if (!item || typeof item !== 'object') {
          errors.push(`${at}.items[${i}] must be an object`);
          return;
        }
        plain(item.text, `${at}.items[${i}].text`, 24, errors, 1);
        if (item.trailing !== undefined) {
          plain(item.trailing, `${at}.items[${i}].trailing`, 12, errors);
        }
      });
      break;
    case 'iconRow':
      if (!Array.isArray(block.icons) || block.icons.length < 1 || block.icons.length > 6) {
        errors.push(`${at}.icons must have 1–6 entries`);
        break;
      }
      block.icons.forEach((icon, i) => plain(icon, `${at}.icons[${i}]`, 48, errors, 1));
      break;
    case 'image':
      if (typeof block.uri !== 'string' || !block.uri.startsWith('file://')) {
        errors.push(`${at}.uri must be an absolute file:// URI`);
      }
      if (block.height !== undefined) {
        if (!Number.isInteger(block.height) || block.height < 24 || block.height > 120) {
          errors.push(`${at}.height must be an integer between 24 and 120`);
        }
      }
      break;
    case 'divider':
      break;
  }
}

export function validate(spec) {
  const errors = [];
  const warnings = [];

  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    return { errors: ['spec must be a JSON object'], warnings };
  }
  if (spec.v !== 0) {
    errors.push('v must be 0');
  }
  plain(spec.title, 'title', 24, errors, 1);
  if (spec.theme !== undefined && !THEMES.has(spec.theme)) {
    errors.push(`theme must be one of ${[...THEMES].join(', ')}`);
  }
  if (spec.accent !== undefined && (typeof spec.accent !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(spec.accent))) {
    errors.push('accent must be #RRGGBB');
  }
  if (spec.link !== undefined && (typeof spec.link !== 'string' || !spec.link.startsWith('michelangelo://'))) {
    errors.push('link must be a michelangelo:// URI');
  }
  if (!Array.isArray(spec.blocks) || spec.blocks.length < 1 || spec.blocks.length > 8) {
    errors.push('blocks must have 1–8 entries');
  } else {
    spec.blocks.forEach((block, i) => checkBlock(block, i, errors, warnings));
  }

  const bytes = Buffer.byteLength(JSON.stringify(spec));
  if (bytes > MAX_BYTES) {
    errors.push(`serialized spec is ${bytes} bytes, max ${MAX_BYTES}`);
  }

  return { errors, warnings };
}

function main(files) {
  if (files.length === 0) {
    console.error('usage: node tools/validate.mjs <spec.json> [...]');
    process.exit(2);
  }

  let failed = 0;
  for (const file of files) {
    let spec;
    try {
      spec = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      console.log(`FAIL ${basename(file)}: ${error.message}`);
      failed += 1;
      continue;
    }
    const { errors, warnings } = validate(spec);
    if (errors.length > 0) {
      failed += 1;
      console.log(`FAIL ${basename(file)}`);
      for (const message of errors) console.log(`  error: ${message}`);
      for (const message of warnings) console.log(`  warn:  ${message}`);
    } else {
      console.log(`OK   ${basename(file)}${warnings.length ? ` (${warnings.length} warning)` : ''}`);
      for (const message of warnings) console.log(`  warn:  ${message}`);
    }
  }

  if (failed > 0) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
