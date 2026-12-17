import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ActionEditor from './ActionEditor';
import { parseBatch } from './Batch';
import { tree } from './Center';
import PersonnelDrawer from './PersonnelDrawer';
import { payload } from './personnelForm';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request, Link: () => null }));
vi.mock('../ChargeCatalog/feedback', () => ({ errorMessage: String }));
it('按机构展示下级组织与未分配人员', () => {
  const nodes = tree(
    ['甲院'],
    [
      { company: '甲院', name: 'b', title: '诊室', parent: 'a' },
      { company: '甲院', name: 'a', title: '门诊部' },
    ],
  );
  expect(nodes[1].children?.[0].children?.[0].value).toBe('d:b');
  expect(nodes[1].children?.[1].value).toBe('n:甲院');
});
it('模板跳过表头并保留工号前导零，拒绝多余列和过大的批次', () => {
  const a = '张三\t男\t1990-01-01\t2020-01-01\t康复科\t0012\t医生\t康复治疗科';
  expect(
    parseBatch(
      `\uFEFF姓名,性别,出生日期,入职日期,组织部门,工号,医务类型,医疗科室\r\n${a.replaceAll('\t', ',')}`,
    )[0],
  ).toMatchObject({ employee_number: '0012', kind: '医生' });
  expect(parseBatch(a)).toHaveLength(1);
  expect(() => parseBatch(`${a}\t角色`)).toThrow();
  expect(() => parseBatch(Array(51).fill(a).join('\n'))).toThrow();
});
it('按建档对象提交人员补充资料，不把隐藏的医务字段附到账号', () => {
  const v = {
    first_name: '李',
    phone: '1234567',
    designation: '主管',
    with_license: true,
    credential: { name: '执业证', number: '01' },
  };
  expect(payload({ ...v, mode: 'internal' }, {})).toMatchObject({
    profile: { phone: '1234567' },
    employee: { designation: '主管' },
    credential: { number: '01' },
  });
  const user = payload({ ...v, mode: 'account' }, {});
  expect(user).not.toHaveProperty('credential');
  expect(user).not.toHaveProperty('profile');
});
it('入职向导只推荐可分配岗位，核对前不保存人员', async () => {
  request.mockReset().mockImplementation(async (path) => ({
    message: path.endsWith('creation_options')
      ? {
          can_create: true,
          can_assign_roles: true,
          roles: [
            { name: 'Rehab Physician', desk_access: true, label: '开单医师' },
          ],
        }
      : path.endsWith('list_people')
        ? { data: [] }
        : path.endsWith('save')
          ? { user: 'test@example.invalid' }
          : [],
  }));
  const done = vi.fn();
  await render(
    <App>
      <PersonnelDrawer
        open
        initialView="all"
        rights={{
          center: true,
          can_create_user: true,
          can_create_employee: true,
          can_create_practitioner: true,
        }}
        onClose={() => {}}
        onSaved={done}
      />
    </App>,
  );
  await expect
    .element(page.getByText('康复医师', { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText('康复系统管理员', { exact: true }))
    .not.toBeInTheDocument();
  await page.getByText('仅办理账号', { exact: true }).click();
  await page.getByText('下一步', { exact: true }).click();
  await page.getByLabelText('姓名', { exact: true }).fill('示例账号');
  await page.getByText('下一步', { exact: true }).click();
  await page
    .getByLabelText('登录邮箱', { exact: true })
    .fill('test@example.invalid');
  const fields = document.querySelectorAll<HTMLInputElement>(
    'input[type=password]',
  );
  for (const input of fields)
    await page.elementLocator(input).fill('QA-Example-2026');
  await page.getByText('核对资料', { exact: true }).click();
  await expect
    .element(page.getByText('账号办理', { exact: true }))
    .toBeVisible();
  expect(done).not.toHaveBeenCalled();
  expect(
    document.querySelector('.ant-descriptions')?.textContent,
  ).not.toContain('QA-Example');
  await page.getByText('保存人员', { exact: true }).click();
  await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});
it('有关联任务时仅展示阻断原因，不能确认停职', async () => {
  request.mockReset().mockResolvedValue({
    message: { token: '', blocked: ['存在未交接任务'], lines: ['停职'] },
  });
  await render(
    <App>
      <ActionEditor
        detail={{
          row: {
            key: 'e',
            display_name: '临床示例',
            issues: [],
            notes: [],
            work: {},
          },
          version: '1',
          can_move: true,
          can_status: true,
          can_profile: true,
          can_credential: false,
          profile: {},
          credentials: [],
        }}
        action="suspend"
        onDone={() => {}}
        onClose={() => {}}
      />
    </App>,
  );
  await page.getByLabelText('办理说明', { exact: true }).fill('交接后停职');
  await page.getByText('预览影响', { exact: true }).click();
  await expect.element(page.getByText('存在未交接任务')).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: /确认停职/ }))
    .toBeDisabled();
  expect(request).toHaveBeenCalledTimes(1);
});
