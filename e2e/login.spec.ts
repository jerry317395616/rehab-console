import { expect, test } from '@playwright/test';

test('signs in, selects a visit and queues an initial assessment after a catalog reload', async ({
  page,
}) => {
  test.setTimeout(120_000);
  let signedIn = false;
  const unexpected: string[] = [];
  const checked: Array<string | null> = [];
  const doctorMenu = {
    id: 'doctor',
    title: '医生工作站',
    target: { type: 'Report', name: 'Rehab Doctor Workstation' },
  };
  const visit = {
    key: 'pe:V-TEST',
    name: 'V-TEST',
    kind: 'outpatient',
    patient: 'P-TEST',
    patient_name: '示例患者',
    status: 'Open',
    company: '示例医院',
    department: '康复医学科',
    date: '2026-12-12',
    time: '08:30:00',
    completion_blocker: '完成接诊需要门诊接诊（Patient Encounter）的提交权限。',
  };
  const scales: Array<{ label: string; value: string; count: number }> = [];
  const responses = new Map<string, unknown>([
    [
      'workstation_summary.get_summary',
      {
        jobs: ['开单医师'],
        as_of: '2026-12-12 08:45',
        timezone: 'Asia/Shanghai',
        cards: [
          { key: 'myVisits', item_id: doctorMenu.id, count: 1, state: 'ok' },
        ],
        checks: [
          {
            name: '生成治疗计划',
            ready: false,
            action: '请联系医院管理员核对 Therapy Plan 的读取、新建权限。',
          },
        ],
      },
    ],
    [
      'personnel_directory.get_console_application',
      {
        app: { name: 'rehab', title: '康复管理演示' },
        supported: true,
        modules: [{ name: 'Rehab', title: '康复管理', items: [doctorMenu] }],
      },
    ],
    [
      'doctor_workstation.get_options',
      {
        doctor: [{ value: 'D-TEST' }],
        site_now: '2026-12-12 08:45:00',
        patient_sources: [{ kind: 'outpatient', today: true }],
      },
    ],
    [
      'doctor_pathway.workspace',
      {
        key: visit.key,
        patient: visit.patient,
        episodes: [],
        plans: [],
        reports: [],
        goals: [],
        orders: [],
      },
    ],
    [
      'initial_assessment.picker',
      {
        user: 'operator@example.test',
        scales,
        packages: [],
        favorites: [],
        bundles: [],
        recent: [],
        version: 'V1',
      },
    ],
    [
      'doctor_workstation.references',
      [
        {
          label: '示例治疗师',
          value: 'staff@example.test',
          roles: ['Rehab Therapist'],
        },
      ],
    ],
    [
      'initial_assessment.check_scale',
      { required: false, reason: '医师本人下达' },
    ],
    ['doctor_workstation.get_patient_choices', { data: [visit], total: 1 }],
    ['doctor_workstation.get_patient_encounters', { data: [visit], total: 1 }],
    [
      'doctor_workstation.get_context',
      {
        context: visit,
        visit: { row: visit, values: {} },
        records: [],
        can_open: true,
      },
    ],
  ]);
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/login') && route.request().method() === 'POST') {
      signedIn = true;
      return route.fulfill({ json: { message: 'Logged In' } });
    }
    if (signedIn && path.endsWith('.get_session')) {
      return route.fulfill({
        json: {
          message: {
            userid: 'operator@example.test',
            name: 'Example Operator',
            roles: [],
            site: 'rehab.example.test',
            capabilities: { can_admin: false },
            csrf_token: 'example-test-token',
          },
        },
      });
    }
    if (signedIn && path.endsWith('.get_apps')) {
      return route.fulfill({
        json: { message: [{ name: 'rehab', title: '康复管理演示' }] },
      });
    }
    const method = path.replace('/api/method/rehab.', '');
    if (
      signedIn &&
      route.request().method() === 'GET' &&
      responses.has(method)
    ) {
      if (method.startsWith('initial_assessment.')) {
        const query = new URL(route.request().url()).searchParams;
        checked.push(query.get('key'));
        if (method.endsWith('.check_scale'))
          checked.push(query.get('template'));
      }
      return route.fulfill({ json: { message: responses.get(method) } });
    }
    if (signedIn) unexpected.push(method);
    return route.fulfill({ status: 401, json: { message: 'Sign in first' } });
  });

  await page.goto('/console/user/login');
  await expect(page.getByText('账号登录', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByPlaceholder('请输入医院账号').fill('operator@example.test');
  await page.getByPlaceholder('请输入密码').fill('synthetic-password');
  await page.getByRole('button', { name: /^登\s*录$/ }).click();

  await expect(page).toHaveURL(/\/console\/apps$/);
  // The development server compiles routes on their first visit.
  await expect(page.getByText('康复管理演示')).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText(/请联系医院管理员核对 Therapy Plan/),
  ).toBeVisible();
  await page.getByRole('button', { name: /今日本人门诊患者/ }).click();
  await expect(page).toHaveURL(/\/Rehab\/doctor\?handoff=myVisits$/);
  const dialog = page.getByRole('dialog', { name: '选择患者及就诊' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await dialog
    .getByRole('radio', { name: /示例患者/ })
    .click({ timeout: 10000 });
  await dialog.getByRole('radio', { name: /V-TEST/ }).click({ timeout: 10000 });
  await dialog.getByRole('button', { name: '进入本次就诊' }).click();
  await expect(page.getByText(visit.completion_blocker)).toBeVisible();
  await expect(
    page.getByRole('button', { name: '开立医嘱', exact: true }),
  ).toBeEnabled();
  const treatment = page.getByRole('tab', { name: '康复医嘱', exact: true });
  await treatment.click();
  await expect(
    page.getByRole('button', { name: '新建康复医嘱' }),
  ).toBeEnabled();
  await page.getByRole('tab', { name: '评估医嘱', exact: true }).click();
  await page.getByRole('button', { name: '新建评估医嘱' }).click();
  const assessment = page.getByRole('dialog', { name: /新开评估医嘱/ });
  // The dev server builds the assessment drawer on its first open.
  await expect(assessment).toBeVisible({ timeout: 30_000 });
  await expect(assessment.getByText('门诊初评须在接诊当天完成')).toBeVisible();
  await expect(assessment.getByText('当前没有可选量表')).toBeVisible();
  const queue = assessment.getByRole('button', { name: '加入待开清单' });
  await expect(queue).toBeDisabled();
  scales.push({ label: '示例活动评估', value: 'A-TEST', count: 2 });
  await assessment.getByRole('button', { name: '重新加载量表' }).click();
  await assessment.getByText('示例活动评估', { exact: true }).click();
  await assessment.getByText('本人评估', { exact: true }).click();
  await assessment
    .getByPlaceholder('填写评估目的、重点及注意事项')
    .fill('隔离验收');
  await queue.click();
  await treatment.click();
  const pending = page.getByRole('region', { name: '本次待开清单' });
  await expect(pending.getByText('A-TEST', { exact: true })).toBeVisible();
  expect(checked).toEqual([visit.key, visit.key, visit.key, 'A-TEST']);
  expect(unexpected).toEqual([]);
});
