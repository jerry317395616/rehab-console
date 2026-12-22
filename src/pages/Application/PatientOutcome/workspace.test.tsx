import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import PatientOutcome from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
it('keeps encounter-scoped outcome tabs read-only for a consultation user', async () => {
  const encounter = 'pe:ENC-1';
  const patient = 'P-03';
  const episode = {
    name: 'EP-1',
    title: '康复疗程',
    modified: 'v1',
    status: 'Active',
  };
  api.mockImplementation(async (url, config) => {
    expect(config.method).toBe('GET');
    expect(config.params).toMatchObject({ patient, encounter });
    if (url.endsWith('.episodes')) return { message: [episode] };
    expect(url).toMatch(/workspace$/);
    expect(config.params.episode).toBe(episode.name);
    return {
      message: {
        episode,
        actor: 'viewer',
        assessments: null,
        summaries: [],
        documents: [],
        templates: [],
        can_write_document: false,
        can_write_summary: false,
        can_manage: false,
      },
    };
  });
  await page.viewport(1000, 800);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <PatientOutcome patient={patient} encounterKey={encounter} />
      </App>
    </ConfigProvider>,
  );
  await expect
    .element(page.getByText('当前没有可新建的文书，请选择已有记录查看'))
    .toBeVisible();
  await page.getByRole('tab', { name: '评估对照' }).click();
  await expect.element(page.getByText('当前账号无权读取评估')).toBeVisible();
  await page.getByRole('tab', { name: '疗程小结' }).click();
  await expect.element(page.getByText('请选择已有小结查看')).toBeVisible();
  await page.getByRole('tab', { name: '疗程结案' }).click();
  await expect.element(page.getByText('当前账号无结案权限')).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '确认结案' }))
    .not.toBeInTheDocument();
  await page.getByRole('tab', { name: '随访交接' }).click();
  await expect
    .element(page.getByText(/门诊后续安排请填写在疗程小结/))
    .toBeVisible();
  expect(api).toHaveBeenCalledTimes(2);
});
it.each(['Admitted', 'Discharged'])(
  'explains handoff requirements before starting a draft for %s',
  async (visitStatus) => {
    const episode = { name: 'EP-1', title: '验收', status: 'Closed' };
    api.mockReset().mockImplementation(async (url) => {
      if (url.endsWith('.episodes')) return { message: [episode] };
      if (url.endsWith('.workspace'))
        return {
          message: {
            episode,
            summaries: [],
            documents: [],
            templates: [],
            assessments: [],
          },
        };
      if (url.endsWith('.followup_context'))
        return {
          message: { plans: [], options: { templates: [], assignees: [] } },
        };
      throw Error(url);
    });
    await render(
      <App>
        <PatientOutcome
          patient="T1"
          initialSection="handoff"
          encounterKey="ip:T2"
          visitStatus={visitStatus}
        />
      </App>,
    );
    if (visitStatus === 'Admitted') {
      await expect
        .element(page.getByText('当前住院记录尚未确认出院'))
        .toBeVisible();
      expect(
        api.mock.calls.some(([url]) => url.endsWith('.followup_context')),
      ).toBe(false);
    } else {
      await expect
        .element(page.getByText(/没有可用的已发布随访模板/))
        .toBeVisible();
      await expect.element(page.getByText(/没有可选的随访人员/)).toBeVisible();
    }
    await expect
      .element(page.getByRole('button', { name: '建立出院随访草稿' }))
      .not.toBeInTheDocument();
  },
);

const context = { patient: 'P-03', encounter: 'pe:ENC-1', episode: 'EP-1' };
const ready = {
  ...context,
  modified: 'v1',
  stamp: 'check-1',
  checked_at: '2026-12-20 15:00:00',
  required: true,
  orders: 1,
  finals: 1,
  summaries: 1,
  ready: true,
  issues: [],
};
const finalFacts = {
  patient: context.patient,
  key: context.encounter,
  episode: context.episode,
  assessment: 'f',
  stamp: 'source-1',
  limited: false,
  comparison: {
    title: '功能量表',
    current: { name: 'f', at: '2026-12-20 14:00:00', score: 0 },
    baseline: { name: 'i', at: '2026-12-10 10:00:00', score: 6 },
    previous: { name: 'm', at: '2026-12-15 14:00:00', score: 3 },
  },
  goals: [
    {
      name: 'g',
      title: '目标甲',
      reading: { assessment: 'f', outcome: 'Achieved' },
    },
  ],
  sessions: [
    { name: 't1', at: '2026-12-14', project: '训练甲' },
    { name: 't2', at: '2026-12-15', project: '训练甲' },
  ],
};
const btn = (name: string) => page.getByRole('button', { name, exact: true });
const startOutcome = async (
  section: 'summary' | 'close',
  read: () => unknown,
  onContinue?: (name: string) => void,
) => {
  let episode = {
    name: context.episode,
    title: '本次康复疗程',
    modified: 'v1',
    status: 'Active',
  };
  const applied = vi.fn();
  api.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('.episodes')) return { message: [episode] };
    if (url.endsWith('.apply')) {
      const fields = config.data.data;
      applied(fields);
      if (fields.action === 'close') episode = { ...episode, status: 'Closed' };
      return { message: { episode, name: 'saved' } };
    }
    expect(config.params).toMatchObject(context);
    if (url.endsWith('.participants')) return { message: [] };
    if (url.endsWith('.workspace'))
      return {
        message: {
          episode,
          actor: 'doctor',
          can_manage: true,
          can_continue: episode.status === 'Closed',
          can_write_summary: true,
          assessments: [
            {
              name: 'f',
              stage: 'Final',
              validity: 'Current',
              linked: true,
              total_score: 0,
              template_name_snapshot: '功能量表',
            },
          ],
          summaries: [],
          documents: [],
          templates: [],
        },
      };
    if (url.endsWith('.facts') || url.endsWith('.preview'))
      return { message: read() };
    throw Error(url);
  });
  await page.viewport(920, 830);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <PatientOutcome
          patient={context.patient}
          encounterKey={context.encounter}
          onContinue={onContinue}
          initialSection={section}
          initialEpisode={context.episode}
          initialAssessment="f"
        />
      </App>
    </ConfigProvider>,
  );
  return applied;
};
it('keeps manual notes and zero scores, and requires an explicit inclusion and save', async () => {
  const save = await startOutcome('summary', () => finalFacts);
  await expect.element(btn('追加到小结')).toBeVisible();
  const field = page.getByRole('textbox', { name: '评估发现' });
  await expect.element(field).toHaveValue('');
  await field.fill('原有内容');
  await page.getByRole('textbox', { name: '小结标题' }).fill('结案小结');
  await btn('追加到小结').click();
  await expect.element(btn('已加入本次草稿')).toBeDisabled();
  expect(save).not.toHaveBeenCalled();
  await btn('保存至当前疗程').click();
  await expect.poll(() => save.mock.calls.length).toBe(1);
  expect(save.mock.calls[0][0]).toMatchObject({
    ...context,
    action: 'save_summary',
    reference: { name: 'f', stamp: 'source-1' },
    summary: {
      assessment: expect.stringMatching(
        /原有内容\n功能量表.*0 分.*6 分.*较初评 -6 分.*较中评 -3 分/,
      ),
      treatment: expect.stringMatching(/训练甲 2 次/),
      goals: expect.stringMatching(
        /可见评价 1\/1 项，已达成 1 项\n目标甲 · 已达成/,
      ),
      outcome: '',
      followup: '',
    },
  });
});
it('never presents facts from another course and retains manually entered content across source refresh', async () => {
  let stale = true;
  await startOutcome('summary', () =>
    stale ? { ...finalFacts, episode: 'other' } : finalFacts,
  );
  await expect
    .element(page.getByText('暂时无法引用，请重新核对终评和疗程'))
    .toBeVisible();
  expect(btn('追加到小结').elements()).toHaveLength(0);
  const field = page.getByRole('textbox', { name: '评估发现' });
  await field.fill('手动记录');
  stale = false;
  await btn('刷新来源').click();
  await expect.element(btn('追加到小结')).toBeVisible();
  await expect.element(field).toHaveValue('手动记录');
});
it('lists all blocking tasks then rechecks before closing with explicit confirmation and the latest stamp', async () => {
  const next = vi.fn();
  let open = true;
  const submit = await startOutcome(
    'close',
    () =>
      open
        ? {
            ...ready,
            stamp: 'bad',
            ready: false,
            issues: [
              { code: 'therapy', message: '有未完成治疗' },
              { code: 'nursing', message: '有待处理护理任务' },
            ],
          }
        : ready,
    next,
  );
  await expect.element(page.getByText('有未完成治疗')).toBeVisible();
  await expect.element(page.getByText('有待处理护理任务')).toBeVisible();
  const reason = page.getByRole('textbox', { name: '结案原因' });
  await reason.fill('已完成疗程');
  await expect.element(btn('确认结案')).toBeDisabled();
  open = false;
  await btn('重新核对').click();
  await expect.element(page.getByText('预检通过')).toBeVisible();
  await expect.element(reason).toHaveValue('已完成疗程');
  await expect.element(btn('确认结案')).toBeDisabled();
  await page.getByRole('checkbox', { name: /已核对患者/ }).click();
  await btn('确认结案').click();
  expect(submit).not.toHaveBeenCalled();
  await expect.element(page.getByText('确认结束本次康复疗程？')).toBeVisible();
  await btn('确认结案').last().click();
  await expect.element(page.getByText('本疗程已结案')).toBeVisible();
  expect(next).not.toHaveBeenCalled();
  await btn('建立下一疗程').click();
  expect(next).toHaveBeenCalledExactlyOnceWith(context.episode);
  expect(submit).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      ...context,
      action: 'close',
      stamp: 'check-1',
      expected: 'v1',
      confirmed: true,
      reason: '已完成疗程',
    }),
  );
});
it('rejects a preview against a superseded episode version', async () => {
  const submit = await startOutcome('close', () => ({
    ...ready,
    modified: 'v2',
  }));
  await expect.element(btn('刷新疗程')).toBeVisible();
  await expect.element(btn('确认结案')).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});

it('allows rechecking a changed source and undoing only untouched excerpts', async () => {
  let stamp = 'original';
  const save = await startOutcome('summary', () => ({ ...finalFacts, stamp }));
  const assessment = page.getByRole('textbox', { name: '评估发现' });
  await assessment.fill('医生原文');
  await btn('追加到小结').click();
  const treatment = page.getByRole('textbox', { name: '治疗经过' });
  await treatment.fill('医生补充');
  stamp = 'latest';
  await btn('刷新来源').click();
  await btn('已修订，更新引用依据').click();
  await btn('撤回本次追加').click();
  await btn('确认撤回').click();
  await expect.element(assessment).toHaveValue('医生原文');
  await expect.element(treatment).toHaveValue('医生补充');
  await expect.element(btn('追加到小结')).toBeEnabled();
  expect(save).not.toHaveBeenCalled();
});

it('adds handoff instructions only to the draft and preserves manual text', async () => {
  const save = await startOutcome('summary', () => finalFacts);
  const handoff = page.getByRole('textbox', { name: '后续安排与随访交接' });
  await handoff.fill('已告知家属');
  await btn('填写后续安排与居家指导').click();
  await page.getByLabelText('疗程去向').click();
  await page.getByTitle('居家康复', { exact: true }).click();
  await page
    .getByPlaceholder('填写下一步安排、复诊或随访时间及交接对象')
    .fill('院内随访');
  await btn('追加至小结').click();
  await expect.element(page.getByText('请填写居家康复指导')).toBeVisible();
  await page
    .getByPlaceholder('由医师填写已确认的居家训练内容、频次和注意要点')
    .fill('指导内容样例');
  await btn('追加至小结').click();
  await expect
    .element(page.getByText('请同时填写居家康复的注意事项'))
    .toBeVisible();
  await page
    .getByPlaceholder('请填写需告知患者和家属的风险及处理方式')
    .fill('交接注意事项样例');
  await btn('追加至小结').click();
  await expect
    .element(handoff)
    .toHaveValue(
      '已告知家属\n疗程去向　居家康复\n居家康复指导　指导内容样例\n注意事项　交接注意事项样例\n后续安排　院内随访',
    );
  expect(save).not.toHaveBeenCalled();
});

it('shows only archived guidance at handoff without granting continuation or bypassing discharge', async () => {
  const episode = { name: 'ip-course', title: '住院疗程', status: 'Closed' };
  const note = (status: string, followup: string) => ({
    name: status,
    status,
    payload: {
      participants: [],
      title: '小结' + status,
      summary: {
        followup,
        assessment: '',
        goals: '',
        treatment: '',
        outcome: '',
      },
    },
  });
  api.mockReset().mockImplementation(async (url, config) => {
    expect(config.method).toBe('GET');
    if (url.endsWith('.episodes')) return { message: [episode] };
    if (url.endsWith('.workspace'))
      return {
        message: {
          episode,
          can_continue: false,
          summaries: [
            note('Draft', '未归档内容'),
            note('Archived', '已确认指导'),
          ],
          assessments: [],
          documents: [],
          templates: [],
        },
      };
    throw Error(url);
  });
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <PatientOutcome
          patient="qa"
          encounterKey="ip:qa"
          visitStatus="Admitted"
          initialEpisode="ip-course"
          initialSection="close"
          onContinue={vi.fn()}
        />
      </App>
    </ConfigProvider>,
  );
  await expect.element(page.getByText('本疗程已结案')).toBeVisible();
  expect(btn('建立下一疗程').elements()).toHaveLength(0);
  await btn('查看小结').click();
  await expect
    .element(page.getByRole('textbox', { name: '后续安排与随访交接' }))
    .toHaveValue('已确认指导');
  await btn('查看结案安排').click();
  await btn('随访交接').click();
  await page.getByText(/居家指导与随访交接 · 小结Archived/).click();
  await expect.element(page.getByText('已确认指导')).toBeVisible();
  expect(page.getByText('未归档内容').elements()).toHaveLength(0);
  await expect
    .element(page.getByText('当前住院记录尚未确认出院'))
    .toBeVisible();
});
