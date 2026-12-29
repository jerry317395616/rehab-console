import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import AssessmentWorkstation from './index';
import {
  answerRows,
  initialScores,
  type Question,
  type RuleResult,
} from './service';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const question: Question = {
  idx: 1,
  parameter: '活动评分',
  minimum_score: 0,
  maximum_score: 4,
  answered: 0,
  score: null,
};
const task = {
  patient: 'P-01',
  patient_encounter: 'V-01',
  patient_name: '用例患者',
  name: 'A-01',
  assessment_template: '活动量表',
  stage: 'Initial',
  status: 'Assigned',
  assigned_to: 'assessor',
  due_date: '2026-11-21',
  modified: 'v1',
  responses: [question],
};
const workspace = {
  task,
  capabilities: { can_edit: true, can_submit: true },
  identity: {
    name: 'P-01',
    patient_name: '用例患者',
    sex: 'Female',
    age: 0,
    scope_label: '本次门诊接诊',
  },
  timezone: 'Asia/Shanghai',
};

beforeEach(async () => {
  api.mockReset();
  await page.viewport(1366, 768);
});

it('rejects a mismatched patient or missing authorization on load and keeps unsaved answers after a malformed receipt', async () => {
  api
    .mockResolvedValueOnce({ message: { tasks: [task], has_more: false } })
    .mockResolvedValueOnce({
      message: {
        ...workspace,
        task: { ...task, patient: 'P-02' },
        identity: { ...workspace.identity, name: 'P-02' },
      },
    })
    .mockResolvedValueOnce({ message: { ...workspace, capabilities: {} } })
    .mockResolvedValueOnce({ message: workspace })
    .mockResolvedValueOnce({
      message: { ...workspace, task: { ...task, name: 'A-02' } },
    });
  await render(<AssessmentWorkstation />);
  await page.getByRole('button', { name: '打开评估' }).click();
  const error = page.getByText(
    '无法核对评估任务、患者或操作权限，请重新载入。',
  );
  const reload = page.getByRole('button', { name: '重新载入' });
  const score = page.getByLabelText('1. 活动评分');
  await expect.element(error).toBeVisible();
  await expect.element(score).not.toBeInTheDocument();
  await reload.click();
  await expect.poll(() => api.mock.calls.length).toBe(3);
  await expect.element(error).toBeVisible();
  await expect.element(score).not.toBeInTheDocument();
  await reload.click();
  await score.fill('3');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect.element(page.getByText(/无法核对保存结果/)).toBeVisible();
  await expect.element(score).toHaveValue('3');
  await expect
    .element(page.getByText('评估草稿已保存'))
    .not.toBeInTheDocument();
});

it.each([390, 1366])(
  'opens a visible task as read-only when the current user cannot assess it at %i px',
  async (width) => {
    await page.viewport(width, 844);
    api.mockImplementation(async (url, options) => {
      expect(options.method).toBe('GET');
      if (url.endsWith('.get_tasks'))
        return { message: { tasks: [task], has_more: false } };
      return {
        message: {
          ...workspace,
          capabilities: { can_edit: false, can_submit: false },
        },
      };
    });
    await render(<AssessmentWorkstation />);
    await page.getByRole('button', { name: '打开评估' }).click();
    if (width === 390) {
      await expect
        .element(page.getByRole('button', { name: '0 分', exact: true }))
        .toBeDisabled();
      await page.getByRole('button', { name: '核对与提交' }).click();
    } else {
      await expect.element(page.getByLabelText('1. 活动评分')).toBeDisabled();
    }
    await expect
      .element(page.getByRole('button', { name: '保存草稿' }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: '提交评估' }))
      .not.toBeInTheDocument();
  },
);

it('preserves unsaved answers when a concurrent update rejects a stale version', async () => {
  api.mockImplementation(async (url, options) => {
    if (url.endsWith('.get_tasks'))
      return { message: { tasks: [task], has_more: false } };
    if (url.endsWith('.get_workspace')) return { message: workspace };
    expect(options.data.expected_modified).toBe('v1');
    throw {
      response: {
        data: {
          _server_messages: JSON.stringify([
            { message: '此任务已被更新，请刷新后重新操作。' },
          ]),
        },
      },
    };
  });
  await render(<AssessmentWorkstation />);
  await page.getByRole('button', { name: '打开评估' }).click();
  await page.getByLabelText('1. 活动评分').fill('2');
  await page.getByRole('button', { name: '保存草稿' }).click();
  await expect
    .element(page.getByText('此任务已被更新，请刷新后重新操作。'))
    .toBeVisible();
  await expect.element(page.getByLabelText('1. 活动评分')).toHaveValue('2');
});

it.each([414, 1366])(
  'opens an assigned task, saves zero as an answer and submits the refreshed version at %i px',
  async (width) => {
    await page.viewport(width, 844);
    const mobile = width === 414;
    const mutations: {
      name: string;
      expected_modified: string;
      responses: unknown;
      assessed_at: string;
      conclusion: string;
    }[] = [];
    api.mockImplementation(async (url, options) => {
      if (url.endsWith('.get_tasks')) {
        expect(options.params).toMatchObject({
          patient: '',
          view: 'pending',
          scope: 'mine',
        });
        return { message: { tasks: [task], has_more: false } };
      }
      if (url.endsWith('.get_workspace')) return { message: workspace };
      const submit = url.endsWith('.submit');
      expect(submit || url.endsWith('.save_draft')).toBe(true);
      mutations.push(options.data);
      return {
        message: {
          task: {
            ...task,
            ...options.data,
            modified: submit ? 'v3' : 'v2',
            status: submit ? 'Completed' : 'In Progress',
            total_score: 0,
            responses: [{ ...question, answered: 1, score: 0 }],
          },
          capabilities: { can_edit: !submit, can_submit: !submit },
        },
      };
    });
    await render(<AssessmentWorkstation />);
    await page.getByRole('button', { name: '打开评估' }).click();
    await expect.element(page.getByText('女 0 岁')).toBeVisible();
    if (mobile) {
      await page.getByRole('button', { name: '定位未答', exact: true }).click();
      await page.getByRole('button', { name: '0 分', exact: true }).click();
      await expect.element(page.getByText(/已答 1 \/ 1 题/)).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } else {
      await expect.element(page.getByText(/任务关联就诊号 V-01/)).toBeVisible();
      await page.getByRole('button', { name: '提交评估' }).click();
      await expect
        .element(page.getByText(/请完成量表要求的作答/))
        .toBeVisible();
      expect(page.getByText('提交并归档本次评估？').elements()).toHaveLength(0);
      expect(mutations).toHaveLength(0);
      await page.getByRole('button', { name: '定位未答必填题' }).click();
      await expect
        .poll(
          () =>
            document.activeElement ===
            page.getByLabelText('1. 活动评分').element(),
        )
        .toBe(true);
      await page.getByLabelText('1. 活动评分').fill('0');
      await expect.element(page.getByText('已作答 1 / 1')).toBeVisible();
    }
    await page.getByRole('button', { name: '保存草稿' }).click();
    await expect.element(page.getByText('评估草稿已保存')).toBeVisible();
    expect(mutations[0]).toMatchObject({
      name: 'A-01',
      expected_modified: 'v1',
      responses: [{ idx: 1, answered: 1, score: 0 }],
    });
    if (mobile) await page.getByRole('button', { name: '核对结果' }).click();
    await page
      .getByLabelText('实际评估时间', { exact: true })
      .fill('2026-11-21T08:00');
    await page.getByLabelText('评估结论', { exact: true }).fill('已完成观察');
    await page.getByRole('button', { name: '提交评估' }).click();
    const archive = page.getByRole('tooltip');
    await expect.element(archive.getByText('用例患者 · P-01')).toBeVisible();
    await expect.element(archive.getByText('活动量表 · 初评')).toBeVisible();
    await page.getByRole('button', { name: '确认提交' }).click();
    await expect.element(page.getByText('评估已提交')).toBeVisible();
    await expect.element(page.getByText('女 0 岁')).toBeVisible();
    expect(workspace.identity.sex).toBe('Female');
    expect(mutations).toHaveLength(2);
    expect(mutations[1]).toMatchObject({
      expected_modified: 'v2',
      conclusion: '已完成观察',
      assessed_at: '2026-11-21 08:00',
    });
    await expect
      .element(page.getByRole('button', { name: '提交评估' }))
      .not.toBeInTheDocument();
  },
);

it('keeps missing, skipped and zero-valued answers distinct when using frozen rules', () => {
  const questions = [
    question,
    { ...question, idx: 2, answered: 1, score: 4 },
    { ...question, idx: 3, answered: 1, score: 0 },
  ];
  const scores = initialScores(questions);
  const rule: RuleResult = {
    ready: true,
    total: 0,
    answered: 1,
    active: 2,
    dimensions: [],
    trace: [{ idx: 2, state: 'Skipped', required: false }],
  };
  expect(answerRows(questions, scores, rule)).toEqual([
    { idx: 1, answered: 0, score: null },
    { idx: 2, answered: 0, score: null },
    { idx: 3, answered: 1, score: 0 },
  ]);
});
