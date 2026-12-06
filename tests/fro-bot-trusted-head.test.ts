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

const SKIP_GATE = "if: steps.prehead.outputs.skip != 'true'"

// Every step of the fro-bot job after the fork guard, as `name` + block text.
function stepsAfterGuard(): {name: string; block: string}[] {
  const guard = WORKFLOW.indexOf('id: prehead')
  const jobEnd = WORKFLOW.indexOf('\n  report-failure:')
  if (guard === -1 || jobEnd === -1) throw new Error('fork guard or report-failure job not found')
  return WORKFLOW.slice(guard, jobEnd)
    .split('\n      - name: ')
    .slice(1)
    .map(block => ({name: block.split('\n')[0]!, block}))
}

describe('fro-bot trusted head SHA', () => {
  test('resolves the same-repository PR head for comment triggers and refuses forks', () => {
    const step = stepBlock('Refuse fork PR heads from comment triggers')
    expect(step).toContain('id: prehead')
    expect(step).toContain("github.event_name == 'issue_comment' && github.event.issue.pull_request")
    expect(step).toContain('exit 1')
    expect(step).toContain('echo "sha=${sha}" >> "$GITHUB_OUTPUT"')
  })

  test('skips a confirmed fork PR instead of failing the run', () => {
    const step = stepBlock('Refuse fork PR heads from comment triggers')
    const fork = step.indexOf('if [ "$is_fork" = "true" ]')
    expect(fork).toBeGreaterThan(-1)
    const forkBranch = step.slice(fork, step.indexOf('fi', fork))
    expect(forkBranch).toContain('::notice::')
    expect(forkBranch).toContain('echo "skip=true" >> "$GITHUB_OUTPUT"')
    expect(forkBranch).toContain('exit 0')
    expect(forkBranch).not.toContain('exit 1')
  })

  test('still fails on unknown fork metadata or a failed lookup so a real failure is reported', () => {
    const step = stepBlock('Refuse fork PR heads from comment triggers')
    const unknown = step.indexOf('if [ "$is_fork" != "false" ]')
    expect(unknown).toBeGreaterThan(step.indexOf('if [ "$is_fork" = "true" ]'))
    const unknownBranch = step.slice(unknown, step.indexOf('fi', unknown))
    expect(unknownBranch).toContain('::error::')
    expect(unknownBranch).toContain('exit 1')
    // The lookup runs under the default `bash -e`, so a failed `gh api` aborts the step.
    expect(step).toContain('pr_json=$(gh api "repos/${REPO}/pulls/${PR_NUMBER}")')
    expect(step).not.toContain('|| true')
  })

  test('gates every later step in the job on the skip output', () => {
    const steps = stepsAfterGuard().filter(({name}) => name !== 'Refuse fork PR heads from comment triggers')
    expect(steps.map(({name}) => name)).toEqual([
      'Checkout repository',
      'Setup Bun',
      'Install dependencies',
      'Run Fro Bot',
    ])
    for (const {name, block} of steps) {
      expect({name, gated: block.includes(SKIP_GATE)}).toEqual({name, gated: true})
    }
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
