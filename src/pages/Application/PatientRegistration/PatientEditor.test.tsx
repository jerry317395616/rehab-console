import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { sexLabel } from './fields';
import PatientEditor from './PatientEditor';
import * as S from './service';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));

vi.mock('./service', () => ({
  preview: vi.fn(),
  confirm: vi.fn(),
  receipt: vi.fn(),
}));

const options: S.Options = {
  genders: [
    { value: 'Female', label: '女' },
    { value: 'Male', label: '男' },
  ],
  countries: [],
  identity_types: [],
  sources: [],
  site_today: '2026-11-30',
  read_fields: ['first_name', 'sex'],
  write_fields: ['first_name', 'sex'],
  can_create: true,
  can_read_visits: true,
};
const preview: S.Preview = {
  token: 'verified',
  blocked: false,
  has_possible_duplicates: false,
  candidates: [],
  changes: [],
  notice: '查重完成',
  action: '患者建档',
  can_confirm: true,
};

async function previewPatient(report: S.Preview) {
  vi.clearAllMocks();
  vi.mocked(S.preview).mockResolvedValue(report);
  const onSaved = vi.fn();
  await render(
    <App>
      <PatientEditor
        options={options}
        initialSearch="李宁"
        allowContinue
        onClose={vi.fn()}
        onSaved={onSaved}
      />
    </App>,
  );
  await expect.element(page.getByLabelText('姓名／名')).toHaveValue('李宁');
  await expect
    .element(page.getByText(/患者编号将在保存后自动生成/))
    .toBeVisible();
  await page.getByLabelText('性别').click();
  await page.getByTitle('女', { exact: true }).click();
  await page.getByRole('button', { name: '查重并预览' }).click();
  await expect.element(page.getByText('查重完成')).toBeVisible();
  await expect
    .poll(
      () =>
        document.activeElement ===
        page.getByRole('region', { name: '查重结果与资料核对' }).element(),
    )
    .toBe(true);
  return onSaved;
}

it('respects site labels and preserves unknown, missing and already localized sex values', () => {
  expect(sexLabel('Female', [{ value: 'Female', label: '院内女' }])).toBe(
    '院内女',
  );
  expect(sexLabel('Male', [{ value: 'Male', label: 'Male' }])).toBe('男');
  expect(sexLabel('Other')).toBe('其他');
  expect(sexLabel('女')).toBe('女');
  expect(sexLabel('未说明')).toBe('未说明');
  expect(sexLabel(null)).toBe('');
  expect(sexLabel(undefined)).toBe('');
});

it.each(['', 'Male'])(
  'uses the configured gender labels in the comparison from "%s" without changing the submitted code',
  async (before) => {
    const change = { field: 'sex', before, after: 'Female' };
    await previewPatient({ ...preview, changes: [change] });
    const review = page.getByRole('region', { name: '查重结果与资料核对' });
    await expect
      .element(review.getByText(before ? '男' : '—', { exact: true }))
      .toBeVisible();
    await expect.element(review.getByText('女', { exact: true })).toBeVisible();
    expect(review.element().textContent).not.toMatch(/Male|Female/);
    expect(change).toEqual({ field: 'sex', before, after: 'Female' });
    expect(S.preview).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({ sex: 'Female' }),
      }),
    );
  },
);

it('warns about disabled customer linking without preventing registration', async () => {
  const billing_notice = '本站未开启自动关联收费客户。';
  await previewPatient({ ...preview, billing_notice });
  await expect.element(page.getByText(billing_notice)).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '仅保存档案' }))
    .toBeEnabled();
});

it('returns the created patient without opening a visit when only saving the file', async () => {
  const onSaved = await previewPatient(preview);
  vi.mocked(S.confirm).mockResolvedValue({ name: 'P-00194', replayed: false });
  await page.getByRole('button', { name: '仅保存档案' }).click();
  await vi.waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith(
      { value: 'P-00194', label: '李宁' },
      false,
    ),
  );
  await expect
    .element(page.getByText('患者档案已保存，患者编号 P-00194'))
    .toBeVisible();
  expect(S.confirm).toHaveBeenCalledOnce();
});

it('continues with the committed patient from the receipt after an interrupted response', async () => {
  const onSaved = await previewPatient(preview);
  vi.mocked(S.confirm).mockRejectedValue(new Error('connection interrupted'));
  vi.mocked(S.receipt).mockResolvedValue({ name: 'PAT-2' });
  await page.getByRole('button', { name: '保存并继续登记' }).click();
  await vi.waitFor(() =>
    expect(onSaved).toHaveBeenCalledWith(
      { value: 'PAT-2', label: 'PAT-2' },
      true,
    ),
  );
  const request = vi.mocked(S.preview).mock.calls[0][0] as {
    request_id: string;
  };
  expect(S.receipt).toHaveBeenCalledWith(request.request_id);
  await expect
    .element(page.getByText('患者档案已保存，患者编号 PAT-2'))
    .toBeVisible();
  expect(S.confirm).toHaveBeenCalledOnce();
});

it('can select an existing candidate when duplicate checking blocks creation', async () => {
  const onSaved = await previewPatient({
    ...preview,
    blocked: true,
    can_confirm: false,
    has_possible_duplicates: true,
    candidates: [
      { name: 'PAT-3', patient_name: '李宁', match: '证件号码相同' },
    ],
  });
  await expect
    .element(page.getByRole('button', { name: '保存并继续登记' }))
    .toBeDisabled();
  await page.getByRole('button', { name: '选用此档案接诊' }).click();
  expect(onSaved).toHaveBeenCalledWith({ value: 'PAT-3', label: '李宁' }, true);
  expect(S.confirm).not.toHaveBeenCalled();
});
