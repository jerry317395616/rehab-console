import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import DoctorWorkstation from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({
  request: api,
  history: { block: () => () => {} },
}));

const first = {
  key: 'pe:V-ONE',
  name: 'V-ONE',
  patient: 'TEST-ONE',
  patient_name: '隔离患者甲',
  sex: '女',
  age: 35,
  kind: 'outpatient',
  company: '隔离医院',
  department: '康复科',
  date: '2026-12-12',
  status: 'Open',
};
const second = {
  ...first,
  key: 'pe:V-TWO',
  name: 'V-TWO',
  patient: 'TEST-TWO',
  patient_name: '隔离患者乙',
};
const progress = { planned: 12, completed: 3, reserved: 4, remaining: 5 };
function treatment(index: number) {
  return {
    name: `O-${index}`,
    doctype: 'Rehab Order',
    kind: 'Treatment',
    status: 'Authorized',
    title: `YZ-${index}`,
    can_stop: true,
    progress,
    order_items: [
      {
        kind: 'Treatment',
        order_item: `YZ-${index}`,
        therapy_type: `模拟治疗项目${index}`,
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        sessions: 12,
      },
    ],
  };
}
const assessment = {
  name: 'A-1',
  doctype: 'Rehab Clinical Workspace',
  kind: 'AssessmentOrder',
  title: '模拟评估量表',
  status: 'Pending Review',
  reviewer_name: '复核医师甲',
  can_review: true,
  order_items: [
    {
      kind: 'Assessment',
      template: '模拟评估量表',
      stage: 'Interim',
      due_date: '2026-12-15',
    },
  ],
};
function context(visit: typeof first, records: unknown[], can_open = true) {
  return {
    context: visit,
    visit: { row: visit, values: {} },
    records,
    can_open,
  };
}
const write = vi.fn();
const readPath = vi.fn();
async function mount(
  width: number,
  read: (key: string) => unknown,
  scaleReviewer = false,
) {
  await page.viewport(width, 768);
  write.mockReset();
  readPath.mockReset();
  api.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('doctor_pathway.workspace'))
      return {
        message: {
          ...config.params,
          orders: [],
          episodes: [],
          plans: [],
          goals: [],
          reports: [],
          ...(await readPath(config.params)),
        },
      };
    switch (url.split('.').at(-1)) {
      case 'get_options':
        return {
          message: {
            doctor: [{ value: 'D-TEST' }],
            can_review_scales: scaleReviewer,
            site_now: '2026-12-31 11:00:00',
            patient_sources: [{ kind: 'outpatient', today: true }],
          },
        };
      case 'get_my_pending_reviews':
        if (!scaleReviewer) throw new Error('Unexpected inbox request');
        return { message: { eligible: true, items: [] } };
      case 'get_patient_choices':
      case 'get_patient_encounters':
        return { message: { data: [second], total: 1 } };
      case 'get_context':
        return { message: await read(config.params.key) };
      default:
        return {
          message: await write(
            url.split('.').at(-1),
            config.data || config.params,
          ),
        };
    }
  });
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App
        style={{
          height: 'calc(100dvh - 8px)',
          boxSizing: 'border-box',
          paddingTop: 56,
          marginInlineStart: width >= 992 ? 244 : 8,
          marginInlineEnd: 8,
        }}
      >
        <DoctorWorkstation initialEncounter={first.key} />
      </App>
    </ConfigProvider>,
  );
  await expect.element(page.getByText('本次就诊 V-ONE')).toBeVisible();
  await expect
    .element(page.getByRole('navigation', { name: '诊疗进程' }))
    .toBeVisible();
  await tab('康复医嘱').click();
}
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const tab = (name: string) => page.getByRole('tab', { name, exact: true });
it.each([false, true])(
  'loads the personal scale inbox only for an eligible doctor (%s)',
  async (eligible) => {
    await mount(1366, () => context(first, []), eligible);
    const inbox = button('待我审核的量表');
    if (eligible) {
      await inbox.click();
      await expect.element(page.getByText('暂无待我审核的量表')).toBeVisible();
    } else {
      await expect.element(inbox).not.toBeInTheDocument();
    }
    const reads = api.mock.calls.filter(([url]) =>
      url.endsWith('scale_bank.get_my_pending_reviews'),
    );
    expect(reads.length > 0).toBe(eligible);
    expect(write).not.toHaveBeenCalled();
  },
);
it.each([1366, 1024, 390, 320])(
  'keeps patient, filters, actions and pagination in view while scrolling at %i × 768',
  async (width) => {
    const data = Array.from({ length: 35 }, (_, i) => treatment(i));
    data[5].order_items[0].order_item = `YZ-${'T'.repeat(100)}`;
    await mount(width, () => context(first, [...data, assessment]));
    await expect.element(button('YZ-0')).toBeVisible();
    await expect.element(button('新建康复医嘱')).toBeVisible();
    const body = button('YZ-0').element().closest('.ant-table-body');
    const pager = document.querySelector('.ant-table-pagination');
    if (!body || !pager)
      throw new Error('Expected a scrolling order table with pagination');
    await vi.waitFor(() => {
      expect(body.clientHeight).toBeGreaterThan(300);
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      );
      expect(pager.getBoundingClientRect().bottom).toBeGreaterThan(730);
      expect(pager.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
      expect(body.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        pager.getBoundingClientRect().top + 1,
      );
    });
    const pinned = [
      button('切换患者').element(),
      button('新建康复医嘱').element(),
      page.getByText('隔离患者甲').element(),
      pager,
    ];
    const tops = () => pinned.map((el) => el.getBoundingClientRect().top);
    const before = tops();
    body.scrollTop = body.scrollHeight;
    expect(body.scrollTop).toBeGreaterThan(0);
    expect(tops()).toEqual(before);
    const last = button('YZ-19').element().getBoundingClientRect();
    expect(last.bottom).toBeLessThanOrEqual(
      body.getBoundingClientRect().bottom + 1,
    );
    expect(last.top).toBeGreaterThan(body.getBoundingClientRect().top);
    await tab('评估医嘱').click();
    await expect.element(button('模拟评估量表')).toBeVisible();
    await expect.element(page.getByText('要求完成 2026-12-15')).toBeVisible();
    await expect.element(button('复核 / 退回')).toBeVisible();
    await expect.element(button('新建评估医嘱')).toBeVisible();
  },
);
it('distinguishes a missing field, explicit denial and an authorised progress snapshot without inferring counts', async () => {
  await mount(1366, () =>
    context(
      first,
      [
        treatment(1),
        { ...treatment(2), progress: null, can_stop: false },
        { ...treatment(3), progress: undefined, can_stop: false },
        { ...treatment(4), status: 'Draft', can_edit: true, can_stop: false },
        { ...assessment, progress },
      ],
      false,
    ),
  );
  const row = (id: number) =>
    page.getByRole('row', { name: new RegExp(`YZ-${id}`) });
  await expect.element(row(1)).toBeVisible();
  expect(row(1).element().textContent).toContain('已完成 3 / 计划 12 次');
  expect(row(1).element().textContent).toContain('占用 4 次 · 剩余 5 次');
  expect(row(2).element().textContent).toContain(
    '权限不足或来源不完整。请联系管理员核对治疗任务、治疗记录的读取范围。',
  );
  for (const id of [2, 3, 4]) {
    expect(row(id).element().textContent).toContain('计划 12 次');
    expect(row(id).element().textContent).not.toMatch(/占用|剩余|已完成/);
  }
  expect(row(3).element().textContent).not.toContain('进度不可用');
  await expect.element(button('新建康复医嘱')).not.toBeInTheDocument();
  await expect
    .element(row(2).getByRole('button', { name: /停\s*止/ }))
    .not.toBeInTheDocument();
  await tab('评估医嘱').click();
  await expect.element(button('模拟评估量表')).toBeVisible();
  await expect.element(page.getByText(/占用|剩余/)).not.toBeInTheDocument();
});
it.each(['issued order details', 'pending order review'])(
  'shows distinct clinical check results and findings in %s',
  async (view) => {
    const row = treatment(1);
    const checks = ['Clear', 'Precaution', 'Contraindicated', 'Unknown'].map(
      (result, index) => ({
        key: `key-${index}`,
        label: `风险项 ${index}`,
        result,
        finding: `发现 ${index}`,
      }),
    );
    const prescription = { risk: { checks } };
    if (view === 'issued order details') {
      await mount(1366, () => context(first, [row]));
      write.mockResolvedValueOnce({
        row,
        content: { prescription_json: prescription },
      });
      await button('YZ-1').click();
    } else {
      const item = { ...row.order_items[0], prescription };
      const items = [item, ...treatment(2).order_items];
      const draft = {
        name: 'D-1',
        kind: 'OrderDraft',
        doctype: 'Rehab Clinical Workspace',
        status: 'Draft',
        can_edit: true,
        modified: 'V1',
        order_items: items,
      };
      await mount(1366, () => context(first, [draft]));
      write
        .mockResolvedValueOnce({ row: draft, content: { items } })
        .mockResolvedValueOnce({ name: draft.name, modified: 'V2', items })
        .mockResolvedValueOnce({
          token: 'preview',
          action: 'submit',
          notice: '核对开立内容',
          summary: {
            rows: items.map((entry, index) => ({
              index,
              action: 'New',
              item: entry,
              candidates: [],
            })),
          },
        });
      await button('载入草稿').click();
      await button('核对待开清单').click();
      const notice = page.getByText('核对开立内容');
      await expect.element(notice).toBeVisible();
      const expand = notice
        .element()
        .closest('[role="dialog"]')
        ?.querySelector<HTMLButtonElement>(
          'tbody button[aria-expanded="false"]',
        );
      if (!expand)
        throw Error('Expected the first pending item expansion button');
      await userEvent.click(expand);
    }
    const labels = ['已核对，可按要求治疗', '需注意', '存在禁忌', '尚未核实'];
    for (const [index, label] of labels.entries()) {
      const riskRow = page.getByRole('row', {
        name: new RegExp(`^风险项 ${index}`),
      });
      await expect
        .element(riskRow.getByText(label, { exact: true }))
        .toBeVisible();
      expect(riskRow.element().textContent).toContain(`发现 ${index}`);
    }
  },
);
it('clears previous filters and ignores a late refresh after switching encounters', async () => {
  let respond: (value: unknown) => void = () => {};
  const read = vi
    .fn()
    .mockReturnValueOnce(context(first, [treatment(1), assessment]))
    .mockReturnValueOnce(
      new Promise((resolve) => {
        respond = resolve;
      }),
    )
    .mockReturnValue(context(second, [treatment(2)]));
  await mount(390, read);
  await page.getByText('本人草稿', { exact: true }).click();
  await expect.element(page.getByText('当前范围暂无康复医嘱')).toBeVisible();
  await tab('评估医嘱').click();
  await page.getByText('待本人复核', { exact: true }).click();
  await button('刷新医嘱').click();
  await button('切换患者').click();
  await page.getByRole('radio', { name: /隔离患者乙/ }).click();
  await page.getByRole('radio', { name: /V-TWO/ }).click();
  await button('进入本次就诊').click();
  await expect.element(page.getByText('本次就诊 V-TWO')).toBeVisible();
  await tab('康复医嘱').click();
  await expect.element(button('YZ-2')).toBeVisible();
  expect(read).toHaveBeenLastCalledWith(second.key);
  respond(context(first, [treatment(3)]));
  await expect.element(page.getByText('本次就诊 V-TWO')).toBeVisible();
  await expect.element(button('YZ-3')).not.toBeInTheDocument();
  await expect.element(page.getByText('隔离患者甲')).not.toBeInTheDocument();
});
it('keeps a combined treatment and assessment draft together until explicit review', async () => {
  const items = [
    ...treatment(1).order_items,
    ...treatment(2).order_items,
    ...assessment.order_items,
  ];
  const draft = {
    name: 'D-1',
    kind: 'OrderDraft',
    doctype: 'Rehab Clinical Workspace',
    status: 'Draft',
    can_edit: true,
    modified: 'V1',
    order_items: items,
  };
  await mount(390, () => context(first, [draft]));
  write
    .mockResolvedValueOnce({ row: draft, content: { items } })
    .mockResolvedValueOnce({ name: draft.name, modified: 'V2', items });
  await button('载入草稿').click();
  const pending = page.getByRole('region', { name: '本次待开清单' });
  await expect
    .element(pending.getByText('康复 2 条 · 评估 1 条'))
    .toBeVisible();
  await expect.element(pending.getByText('模拟评估量表')).toBeVisible();
  await tab('评估医嘱').click();
  await expect.element(pending.getByText('模拟治疗项目1')).toBeVisible();
  expect(pending.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    768,
  );
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(391);
  await button('保存草稿').click();
  await expect.poll(() => write.mock.calls.at(-1)?.[0]).toBe('save_draft');
  expect(write.mock.calls.at(-1)?.[1].data).toMatchObject({
    name: draft.name,
    items,
    key: first.key,
  });
  expect(write).toHaveBeenCalledTimes(2);
});
const datedScore = (n: number, day: string, series = 'a') => ({
  name: `score${day}`,
  assessment_template: 'MBI',
  status: 'Completed',
  total_score: n,
  series_key: series,
  assessed_at: `2026-12-${day} 10:00:00`,
  patient_encounter: 'V-ONE',
});
it('uses only comparable assessments and only this encounter in the activity list', async () => {
  const orders = [
    {
      ...treatment(2),
      execution_stage: 'Scheduled',
      order_items: [
        {
          ...treatment(2).order_items[0],
          planned_duration: 30,
          period_limit: 1,
          period_kind: 'Calendar',
          period_days: 1,
          risk_notice: 'Precautions',
        },
      ],
    },
    assessment,
  ];
  await mount(1366, () => ({
    ...context(first, orders),
    assessment_history: [
      datedScore(10, '12'),
      datedScore(0, '03'),
      { ...datedScore(62, '01', 'b'), patient_encounter: 'OTHER' },
    ],
  }));
  await expect.element(page.getByText('每日 ≤ 1 次')).toBeVisible();
  await expect.element(page.getByText('已预约')).toBeVisible();
  readPath.mockResolvedValueOnce({
    episodes: [{ name: 'EP', status: 'Active' }],
    goals: [{ name: 'GOAL', episode: 'EP', target: '恢复手部活动' }],
  });
  await tab('诊疗概览').click();
  await expect.element(page.getByText('恢复手部活动')).toBeVisible();
  await expect.element(page.getByText(/较图中首次.*10/)).toBeVisible();
  await expect.element(page.getByText(/请查看医嘱注意事项/)).toBeVisible();
  expect(page.getByText('完成评估', { exact: true }).elements()).toHaveLength(
    2,
  );
  expect(page.getByText(/62 分/).elements()).toHaveLength(0);
  write.mockResolvedValueOnce({
    task: { name: 'score03', status: 'Completed', responses: [] },
  });
  await button('2026-12-03 10:00 · 0 分').click();
  await expect.poll(() => write.mock.calls.at(-1)?.[0]).toBe('get_assessment');
  expect(write.mock.calls.at(-1)?.[1]).toMatchObject({ name: 'score03' });
});
it('keeps searches local to the tab and resets them on opening a different visit', async () => {
  await mount(1366, (key) =>
    key === second.key
      ? context(second, [treatment(3)])
      : context(first, [treatment(1), treatment(2), assessment]),
  );
  await page.getByRole('textbox', { name: '搜索医嘱' }).fill('yz-2');
  await expect.element(button('YZ-1')).not.toBeInTheDocument();
  await expect.element(button('YZ-2')).toBeVisible();
  await tab('评估医嘱').click();
  await expect.element(button('模拟评估量表')).toBeVisible();
  await tab('康复医嘱').click();
  await expect
    .element(page.getByRole('textbox', { name: '搜索医嘱' }))
    .toHaveValue('yz-2');
  await button('切换患者').click();
  await page.getByRole('radio', { name: /隔离患者乙/ }).click();
  await page.getByRole('radio', { name: /V-TWO/ }).click();
  await button('进入本次就诊').click();
  await expect.element(page.getByText('本次就诊 V-TWO')).toBeVisible();
  await tab('康复医嘱').click();
  await expect.element(button('YZ-3')).toBeVisible();
  await expect
    .element(page.getByRole('textbox', { name: '搜索医嘱' }))
    .toHaveValue('');
});
it('does not treat an unversioned or unreadable score as a chart or enable orders for read-only users', async () => {
  await mount(390, () => ({
    ...context(first, [], false),
    assessment_history: [
      datedScore(48, '12', ''),
      datedScore(66, '04', ''),
      { ...datedScore(31, '05'), total_score: null },
    ],
  }));
  readPath.mockRejectedValue(new Error('unavailable'));
  await tab('诊疗概览').click();
  await expect.element(page.getByText(/仅有一次可比评分/)).toBeVisible();
  await expect.element(page.getByText(/目标暂不可用/)).toBeVisible();
  expect(button('开立评估').elements()).toHaveLength(0);
  expect(button('开立医嘱').elements()).toHaveLength(0);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(391);
});
it('selects a therapy in the wide drawer, loads its scoped defaults and keeps unconfirmed changes', async () => {
  await mount(1440, () => context(first, []));
  write.mockImplementation(async (method, params) => {
    if (method === 'get_review_requirement') return { required: false };
    if (method === 'picker')
      return {
        favorites: [],
        recent: [],
        bundles: [],
        version: '1',
        projects: ['平衡训练', '运动训练'].map((value) => ({
          label: value,
          value,
          duration_defaults: {
            planned_duration: 30,
            duration_min: 30,
            duration_max: 30,
          },
        })),
      };
    if (params?.kind === 'linked_order_item')
      return [
        { label: '项目1', value: 'YZ-1', sessions: 6, order_term: 'Long Term' },
      ];
    return [];
  });
  await button('新建康复医嘱').click();
  const choices = page.getByRole('complementary', { name: '选择治疗项目' });
  await choices.getByText('平衡训练', { exact: true }).click();
  await expect.element(page.getByText('单次预约时长 30 分钟')).toBeVisible();
  await expect
    .poll(
      () =>
        (
          page
            .getByLabelText('计划次数', { exact: true })
            .element() as HTMLInputElement
        ).value,
    )
    .toBe('6');
  await page.getByText(/频次与临床风险核对/).click();
  await button('每日最多 2 次').click();
  await expect
    .poll(
      () =>
        (
          page
            .getByLabelText('每周期次数上限', { exact: true })
            .element() as HTMLInputElement
        ).value,
    )
    .toBe('2');
  await choices.getByText('运动训练', { exact: true }).click();
  await button('继续编辑').click();
  await expect
    .element(page.getByLabelText('治疗项目', { exact: true }))
    .toHaveValue('平衡训练');
  expect(write.mock.calls.map(([method]) => method)).not.toContain(
    'save_draft',
  );
});
it('keeps the suggested review decision and comment on return, with a fresh acknowledgement before submission', async () => {
  await mount(1366, () => context(first, [assessment]));
  write.mockImplementation((method, params) => {
    if (method === 'preview_action')
      return {
        token: 'reviewed',
        action: 'review',
        notice: '核对复核内容',
        summary: {
          row: assessment,
          decision: params.data.decision,
          reason: params.data.reason,
          plan: {},
        },
      };
    if (method === 'confirm') return { message: '已退回' };
    throw Error(method);
  });
  await tab('评估医嘱').click();
  await button('复核 / 退回').click();
  await page.getByText('退回补充', { exact: true }).click();
  await page.getByLabelText('复核意见').fill('请补充评估目的');
  await button('预览核对').click();
  await expect.element(button('确认退回补充')).toBeDisabled();
  const ack = () => page.getByRole('checkbox', { name: /我已核对患者/ });
  await ack().click();
  await button('返回修改').click();
  await expect
    .element(page.getByLabelText('复核意见'))
    .toHaveValue('请补充评估目的');
  await expect
    .element(page.getByRole('radio', { name: '退回补充' }))
    .toBeChecked();
  await button('预览核对').click();
  await expect.element(button('确认退回补充')).toBeDisabled();
  await ack().click();
  await button('确认退回补充').click();
  await expect
    .poll(() => write.mock.calls.map((c) => c[0]))
    .toEqual(['preview_action', 'preview_action', 'confirm']);
  expect(write.mock.calls.at(-1)?.[1].data.token).toBe('reviewed');
});
it('previews revocation against the exact patient and order, never confirming on dismiss', async () => {
  const row = { ...treatment(1), can_stop: false, can_cancel: true };
  await mount(390, () => context(first, [row]));
  write.mockResolvedValueOnce({
    action: 'cancel',
    token: 'cancel1',
    notice: '核对撤销',
    summary: { row, reason: '填写有误' },
  });
  await button('YZ-1更多操作').click();
  await page.getByRole('menuitem', { name: '撤销医嘱' }).click();
  await page.getByLabelText('撤销原因').fill('填写有误');
  await button('预览核对').click();
  await expect.element(button('确认撤销医嘱')).toBeDisabled();
  const dialog = page.getByRole('dialog', { name: '核对本次医嘱办理' });
  await expect.element(dialog.getByText('本次就诊 V-ONE')).toBeVisible();
  await expect.element(dialog.getByText(/医嘱编号 O-1/)).toBeVisible();
  await button('返回修改').click();
  await expect.element(page.getByLabelText('撤销原因')).toHaveValue('填写有误');
  expect(write.mock.calls.map((c) => c[0])).toEqual(['preview_action']);
});
it('shows the hospital effective time and affected task list when stopping an order', async () => {
  const row = treatment(3);
  await mount(1366, () => context(first, [row]));
  await button('YZ-3更多操作').click();
  await page.getByRole('menuitem', { name: '停止医嘱' }).click();
  await page.getByLabelText('停止原因').fill('调整疗程');
  await button('预览核对').click();
  expect(write).not.toHaveBeenCalled();
  const date = page.getByLabelText('停止生效时间（医院时间）');
  await date.fill('2026-12-15 15:00:00');
  await userEvent.keyboard('{Enter}');
  write.mockResolvedValueOnce({
    action: 'stop',
    token: 's1',
    notice: '核对停止',
    summary: {
      row,
      reason: '调整疗程',
      effective_at: '2026-12-15 15:00:00',
      plan: {
        affected: [
          {
            name: 'TASK-1',
            status: 'Scheduled',
            starts_at: '2026-12-15 16:00',
            ends_at: '2026-12-15 16:30',
          },
        ],
      },
    },
  });
  await button('预览核对').click();
  await expect.element(button('确认停止医嘱')).toBeDisabled();
  await expect
    .element(page.getByText('2026-12-15 15:00:00', { exact: true }))
    .toBeVisible();
  await expect.element(page.getByText('TASK-1', { exact: true })).toBeVisible();
  await button('返回修改').click();
  await expect.element(date).toHaveValue('2026-12-15 15:00:00');
});
it('keeps the active visit visible while jumping to required risk checks in the order drawer', async () => {
  await mount(1366, () => context(first, []));
  write.mockImplementation(async (method) =>
    method === 'picker'
      ? { projects: [], favorites: [], recent: [], bundles: [] }
      : [],
  );
  await button('新建康复医嘱').click();
  await button('快速定位').click();
  await page.getByRole('menuitem', { name: '频次与临床风险' }).click();
  await expect.element(page.getByLabelText('频次计算方式')).toBeVisible();
  const region = page.getByRole('region', { name: '本次就诊' });
  await expect.element(region.getByText('患者编号 TEST-ONE')).toBeVisible();
  expect(region.element().getBoundingClientRect().top).toBeGreaterThan(0);
});
it('distinguishes a scheduled stop from an effective stop without re-offering the action', async () => {
  const marked = (i: number, state: string) => ({
    ...treatment(i),
    stop_state: state,
    stop_at: '2026-12-15 14:03:00',
    execution_stage: 'Awaiting Booking',
    can_stop: false,
  });
  const done = marked(1, 'Stopped');
  await mount(1366, () => context(first, [done, marked(2, 'Scheduled')]));
  await expect.element(page.getByText('已停止', { exact: true })).toBeVisible();
  await expect.element(page.getByText('待停止', { exact: true })).toBeVisible();
  await expect.element(button('YZ-1更多操作')).not.toBeInTheDocument();
  await expect.element(button('YZ-2更多操作')).not.toBeInTheDocument();
  await page.getByText('已结束', { exact: true }).click();
  await expect.element(button('YZ-2')).not.toBeInTheDocument();
  await expect.element(button('YZ-1')).toBeVisible();
  await expect.element(page.getByText(/剩余 5 次/)).not.toBeInTheDocument();
  write.mockResolvedValueOnce({
    row: done,
    content: {},
    tasks: [],
    events: [],
  });
  await button('YZ-1').click();
  await expect
    .element(page.getByText('已停止 · 医院时间 2026-12-15 14:03:00'))
    .toBeVisible();
});

it('does not switch patients when the selected visit returns a different patient', async () => {
  await mount(1366, (key) =>
    context(
      key === first.key ? first : { ...second, patient: 'DIFFERENT' },
      [],
    ),
  );
  await button('切换患者').click();
  await page.getByRole('radio', { name: /隔离患者乙/ }).click();
  await page.getByRole('radio', { name: /V-TWO/ }).click();
  await button('进入本次就诊').click();
  await expect
    .element(page.getByText('返回的患者或就诊不匹配，请重新选择。'))
    .toBeVisible();
  await expect.element(page.getByText('本次就诊 V-ONE')).toBeVisible();
});

it('opens a chart without fetching clinical records before the selected visit is opened', async () => {
  const workspace = () =>
    api.mock.calls.filter(([url]) => url.endsWith('physician_chart.workspace'));
  await mount(1366, () => context(first, []));
  expect(workspace()).toHaveLength(0);
  write.mockImplementation(async (method, params) => {
    if (method !== 'workspace') throw new Error('Unexpected chart request');
    return {
      ...params,
      identity: first,
      history: [],
      templates: [],
      episodes: [],
      writable: false,
    };
  });
  await button('患者病历与结案').click();
  await expect.element(tab('病历书写')).toBeVisible();
  await expect
    .element(page.getByText('请从历史病历中选择记录查看'))
    .toBeVisible();
  expect(workspace()).toHaveLength(1);
  expect(workspace()[0][1].params).toEqual({
    key: first.key,
    patient: first.patient,
  });
  await userEvent.keyboard('{Escape}');
  await expect.element(tab('康复医嘱')).toBeVisible();
  await expect.element(page.getByText('本次就诊 V-ONE')).toBeVisible();
});

it('filters expiring orders, opens a continuation, rechecks risk and keeps the source through the queue', async () => {
  const row = {
    ...treatment(2),
    modified: 'v5',
    can_continue: true,
    attention: ['今日到期'],
  };
  await mount(1366, () => context(first, [row, treatment(3)]));
  const original = row.order_items[0];
  write.mockImplementation((method, params) => {
    if (method === 'prepare_continuation') {
      expect(params).toMatchObject({
        patient: first.patient,
        key: first.key,
        name: row.name,
        mode: 'renew',
        modified: 'v5',
      });
      return {
        key: first.key,
        patient: first.patient,
        mode: 'renew',
        baseline: {
          ...original,
          care_setting: 'Outpatient',
          name: row.name,
          modified: 'v5',
          earliest: '2027-01-01',
        },
        schedule: {
          period_days: 1,
          period_limit: 1,
          period_kind: 'Calendar',
          weekdays: [1, 2, 3],
          gap_minutes: 0,
          equipment: 'Optional',
        },
      };
    }
    if (method === 'picker')
      return {
        projects: [
          {
            value: original.therapy_type,
            label: '运动治疗',
            duration_defaults: {
              duration_min: 20,
              duration_max: 40,
              planned_duration: 30,
            },
          },
        ],
      };
    if (method === 'get_review_requirement') return { required: false };

    if (method === 'references' && params.kind === 'linked_order_item')
      return [{ value: 'YZ-2', label: '运动治疗医嘱' }];
    return [];
  });
  await page.getByText('需关注', { exact: true }).click();
  await expect.element(page.getByText('今日到期')).toBeVisible();
  expect(button('YZ-3').query()).toBeNull();
  await button('YZ-2更多操作').click();
  await page.getByText('续开长期医嘱', { exact: true }).click();
  const input = (name: string) => page.getByLabelText(name, { exact: true });
  await expect.element(input('开始日期')).toHaveValue('2027-01-01');
  await expect.element(input('结束日期')).toHaveValue('');
  await expect.element(input('临床目的与注意事项')).toHaveValue('');
  await input('续开依据').fill('核实继续执行');
  await input('临床目的与注意事项').fill('本次重新核对');
  await button('14 天').click();
  await page.getByText(/频次与临床风险核对/).click();
  await input('核对结果').click();
  await page.getByTitle('已核对，可按要求治疗', { exact: true }).click();
  await page.getByText('已核对，无需额外处置', { exact: true }).click();
  await button('使用当前医院时间').click();
  await button('加入待开清单').click();
  await expect.element(button('核对待开清单')).toBeEnabled();
  const queue = page.getByRole('button', { name: /待开清单 1 项/ });
  if (queue.element().getAttribute('aria-expanded') !== 'true')
    await queue.click();
  await expect.element(page.getByText('续开自 O-2')).toBeVisible();
});

it('suppresses renewal for scheduled stops and permits adjustment preparation only', async () => {
  const row = {
    ...treatment(0),
    modified: 'v3',
    can_continue: true,
    stop_state: 'Scheduled',
    stop_at: '2026-12-30 09:30:00',
    attention: ['已登记停嘱'],
  };
  await mount(1366, () => context(first, [row]));
  await button('YZ-0更多操作').click();
  await expect
    .element(page.getByText('调整长期医嘱', { exact: true }))
    .toBeVisible();
  expect(page.getByText('续开长期医嘱', { exact: true }).query()).toBeNull();
});
