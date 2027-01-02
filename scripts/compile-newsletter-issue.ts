#!/usr/bin/env tsx
/**
 * Validate and compile a repo-authored markdown newsletter issue locally.
 * Performs zero database mutations.
 *
 * Usage:
 *   npx tsx scripts/compile-newsletter-issue.ts <path/to/issue.md> [--json]
 */

import { readFileSync } from "fs";
import path from "path";
import { compileIssue } from "../lib/newsletter/issue-compile";

function main(): void {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const fileArg = args.find((arg) => arg !== "--json");

  if (!fileArg) {
    console.error(
      "Usage: npx tsx scripts/compile-newsletter-issue.ts <path/to/issue.md> [--json]"
    );
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), fileArg);
  let raw: string;
  try {
    raw = readFileSync(resolvedPath, "utf8");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed to read issue file: ${message}`);
    process.exit(1);
  }

  const result = compileIssue(raw);
  if (!result.ok) {
    if (asJson) {
      console.log(JSON.stringify({ ok: false, errors: result.errors }, null, 2));
    } else {
      console.error("Issue compilation failed:");
      for (const error of result.errors) {
        console.error(`  - ${error}`);
      }
    }
    process.exit(1);
  }

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          warnings: result.warnings,
          issue: result.issue,
        },
        null,
        2
      )
    );
    return;
  }

  console.log(`Compiled: ${result.issue.slug}`);
  console.log(`Subject:  ${result.issue.subject}`);
  if (result.issue.preheader) {
    console.log(`Preview:  ${result.issue.preheader}`);
  }
  console.log(`HTML len: ${result.issue.html_body.length}`);
  console.log(`Text len: ${result.issue.text_body.length}`);
  if (result.warnings.length > 0) {
    console.log("Warnings:");
    for (const warning of result.warnings) {
      console.log(`  - ${warning}`);
    }
  }
}

main();
