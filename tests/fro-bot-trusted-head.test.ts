import {describe, expect, test} from 'bun:test'
import {readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const WORKFLOW = readFileSync(join(ROOT, '.github', 'workflows', 'fro-bot.yaml'), 'utf8')

// Slice from a step's `- name:` line to the next step, so assertions stay inside one step.
function stepBlock(name: string): string {
  const start = WORKFLOW.indexOf(`- name: ${name}\n`)
  if (start === -1) throw new Error(`step not found: ${name}`)
  const next = WORKFLOW.indexOf('\n      - name:', start + 1)
  return WORKFLOW.slice(start, next === -1 ? undefined : next)
}

describe('fro-bot trusted head SHA', () => {
  test('resolves the same-repository PR head for comment triggers and refuses forks', () => {
    const step = stepBlock('Refuse fork PR heads from comment triggers')
    expect(step).toContain('id: prehead')
    expect(step).toContain("github.event_name == 'issue_comment' && github.event.issue.pull_request")
    expect(step).toContain('exit 1')
    expect(step).toContain('echo "sha=${sha}" >> "$GITHUB_OUTPUT"')
  })

  test('checks out the trusted head, so the workspace the agent edits is the commit that anchors the push', () => {
    const step = stepBlock('Checkout repository')
    expect(step).toMatch(/steps\.prehead\.outputs\.sha \|\|/)
  })

  test('hands the trusted head to the agent', () => {
    const step = stepBlock('Run Fro Bot')
    expect(step).toContain('trusted-head-sha: ${{ steps.prehead.outputs.sha }}')
  })

  test('runs the fork guard before the checkout and the agent', () => {
    const guard = WORKFLOW.indexOf('id: prehead')
    expect(guard).toBeGreaterThan(-1)
    expect(guard).toBeLessThan(WORKFLOW.indexOf('- name: Checkout repository'))
    expect(guard).toBeLessThan(WORKFLOW.indexOf('- name: Run Fro Bot'))
  })
})
