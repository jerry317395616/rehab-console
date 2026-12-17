import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  BankOutlined,
} from '@ant-design/icons';
import { ProForm, ProFormText } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Form,
  Grid,
  Skeleton,
  Space,
  Steps,
  Tabs,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import { creationError } from '../UserList/creationErrors';
import s from './Organization.module.css';
import OrganizationFields from './OrganizationFields';
import { Business, Clinical, Confirmation } from './OrganizationProfile';
import { History, Overview, Related } from './OrganizationViews';
import {
  type Change,
  type CompanyContext,
  type CompanyField,
  type CompanyForm,
  type CompanyOptions,
  companyValues,
  createCompany,
  getCompany,
  getCompanyOptions,
  type Review,
  reviewOrg,
  saveCompany,
  saveOrg,
  type Tab,
} from './service';

export type CompanyEditor =
  | { kind: 'create' }
  | { kind: 'view' | 'edit'; company: string; tab?: Tab };
const steps = ['基本资料', '医疗机构资料', '业务配置', '核对确认'];
const finance: CompanyField[] = [
  'tax_id',
  'valuation_method',
  'default_currency',
];
const tabs: Record<Tab, string> = {
  overview: '机构概览',
  basic: '基本资料',
  medical: '医疗资质',
  departments: '所属部门',
  people: '机构人员',
  business: '业务设置',
  finance: '财务设置',
  history: '变更记录',
};
const init = { booking_step: 15, enabled: 1, expiry_days: 30 };
const editableTabs: Tab[] = ['basic', 'medical', 'business', 'finance'];

export default function CompanyEditorDrawer({
  editor,
  onClose,
  onSaved,
}: {
  editor?: CompanyEditor;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<CompanyForm>();
  const [options, setOptions] = useState<CompanyOptions>();
  const [context, setContext] = useState<CompanyContext>();
  const [edit, editing] = useState(false);
  const [tab, show] = useState<Tab>('basic');
  const [step, next] = useState(0);
  const [review, confirm] = useState<{ result: Review; input: Change }>();
  const [attempt, retry] = useState(0);
  const [loading, load] = useState(false);
  const [saving, save] = useState(false);
  const [error, fail] = useState('');
  const dirty = useRef(false);
  const lock = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const mobile = !Grid.useBreakpoint().sm;
  const { message, modal } = App.useApp();
  const creating = editor?.kind === 'create';
  const company =
    editor && editor.kind !== 'create' ? editor.company : undefined;
  const workflow = !!(context?.org_enabled || options?.org_enabled);
  const org = context?.org;
  const extended = workflow && (creating ? options?.manage : !!org);
  const canSave = edit && (creating ? options?.can_create : context?.can_edit);
  const visible = creating
    ? options?.create_fields || []
    : context?.read_fields || [];
  const fields = creating ? visible : context?.write_fields || [];
  const hasFinance = visible.some((f) => finance.includes(f));
  const phase = review ? 3 : step;
  const current = creating
    ? (['basic', 'medical', 'business'] as Tab[])[step]
    : tab;
  function reset() {
    dirty.current = false;
    form.resetFields();
    fail('');
    confirm(undefined);
    next(0);
  }
  function scroll() {
    panel.current?.closest('.ant-drawer-body')?.scrollTo({ top: 0 });
  }
  useEffect(() => {
    let active = true;
    setOptions(undefined);
    setContext(undefined);
    dirty.current = false;
    form.resetFields();
    fail('');
    confirm(undefined);
    next(0);
    if (!editor) return;
    load(true);
    const task =
      editor.kind === 'create'
        ? getCompanyOptions().then((o) => {
            if (!active) return;
            setOptions(o);
            editing(true);
            show('basic');
            form.setFieldsValue({
              ...o.defaults,
              is_group: o.defaults.is_group ? 1 : 0,
              settings: init,
              reason: '新增机构',
            });
          })
        : getCompany(editor.company).then((c) => {
            if (!active) return;
            setContext(c);
            const writable = editor.kind === 'edit' && c.can_edit;
            editing(writable);
            show(editor.tab || (!writable && c.org ? 'overview' : 'basic'));
            form.setFieldsValue({
              ...c.company,
              is_group: c.company.is_group ? 1 : 0,
              profile: c.org?.profile,
              settings: c.org?.settings,
            });
          });
    task
      .catch((e) => {
        if (active) {
          fail(creationError(e, '无法读取机构资料，请重试。').message);
          if (statusOf(e) === 401)
            window.dispatchEvent(new Event('rehab:session-expired'));
        }
      })
      .finally(() => {
        if (active) load(false);
      });
    return () => {
      active = false;
    };
  }, [editor, attempt, form]);
  function abandon(action: () => void) {
    if (lock.current) return;
    if (canSave && dirty.current)
      modal.confirm({
        title: '放弃尚未保存的机构资料？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: action,
      });
    else action();
  }
  function go(t: Tab) {
    if (lock.current) return;
    if (!editableTabs.includes(t) && edit) {
      abandon(() => {
        reset();
        form.setFieldsValue({
          ...context?.company,
          profile: org?.profile,
          settings: org?.settings,
        });
        editing(false);
        show(t);
        scroll();
      });
      return;
    }
    show(t);
    scroll();
  }
  function values(): Change {
    const all = form.getFieldsValue(true);
    const native = companyValues(all, fields);
    const data: Change = { values: native, reason: all.reason?.trim() || '' };
    if (company) {
      data.company = company;
      data.version = context?.version;
      for (const k of Object.keys(native) as CompanyField[]) {
        if ((native[k] ?? '') === (context?.company[k] ?? '')) delete native[k];
      }
    }
    if (extended) {
      data.profile = Object.fromEntries(
        Object.entries(all.profile || {})
          .filter(
            ([k, v]) =>
              creating || v !== org?.profile[k as keyof typeof org.profile],
          )
          .map(([k, v]) => [k, v ?? '']),
      );
      data.settings = Object.fromEntries(
        Object.entries(all.settings || {})
          .filter(
            ([k, v]) =>
              creating || v !== org?.settings[k as keyof typeof org.settings],
          )
          .map(([k, v]) => [k, v ?? '']),
      );
    }
    return data;
  }
  async function submit() {
    if (!canSave || lock.current) return;
    lock.current = true;
    save(true);
    fail('');
    try {
      if (review) {
        await saveOrg(review.input, review.result.token);
      } else {
        const advance = creating && extended && step < 2;
        await form.validateFields(
          advance
            ? form
                .getFieldsError()
                .filter((f) =>
                  step === 0
                    ? !finance.includes(f.name[0] as CompanyField) &&
                      f.name[0] !== 'settings' &&
                      f.name[0] !== 'reason' &&
                      (f.name[0] !== 'profile' ||
                        ['director', 'address'].includes(String(f.name[1])))
                    : f.name[0] === 'profile',
                )
                .map((f) => f.name)
            : undefined,
        );
        if (advance) {
          next(step + 1);
          scroll();
          return;
        }
        if (workflow) {
          const input = values();
          const result = await reviewOrg(input);
          confirm({ input, result });
          scroll();
          return;
        }
        const native = companyValues(form.getFieldsValue(true), fields);
        if (creating) await createCompany(native);
        else if (context && company)
          await saveCompany(company, context.company.modified, native);
      }
      void message.success(creating ? '机构已创建。' : '机构资料已保存。');
      dirty.current = false;
      onSaved();
      onClose();
    } catch (e) {
      const formError = (
        e as { errorFields?: { name: string[]; errors: string[] }[] }
      )?.errorFields?.[0];
      if (formError) {
        const [field, key] = formError.name;
        const where: Tab = finance.includes(field as CompanyField)
          ? 'finance'
          : field === 'settings'
            ? 'business'
            : field === 'profile' &&
                !['address', 'director', 'logo'].includes(key)
              ? 'medical'
              : 'basic';
        if (field !== 'reason') {
          if (creating)
            next(where === 'basic' ? 0 : where === 'medical' ? 1 : 2);
          else show(where);
        }
        fail('');
        requestAnimationFrame(() =>
          form.scrollToField(formError.name, { block: 'center', focus: true }),
        );
      } else {
        confirm(undefined);
        fail(creationError(e, '保存失败，请核对资料。').message);
        if (statusOf(e) === 401)
          window.dispatchEvent(new Event('rehab:session-expired'));
      }
      scroll();
    } finally {
      lock.current = false;
      save(false);
    }
  }
  const progress = creating && extended;
  const native = (shown: CompanyField[]) => (
    <OrganizationFields
      embedded={workflow}
      visible={shown}
      writable={fields}
      creating={creating}
      view={!canSave}
      company={company}
      values={context?.company}
      methods={options?.valuation_methods || context?.valuation_methods || []}
    />
  );
  const tabItems = (Object.keys(tabs) as Tab[])
    .filter((t) => {
      if (!org)
        return t === 'basic' || (workflow && t === 'finance' && hasFinance);
      if (t === 'people') return org.staff != null;
      if (t === 'departments') return org.departments != null;
      if (t === 'finance') return hasFinance;
      return true;
    })
    .map((key) => ({ key, label: tabs[key] }));
  return (
    <Drawer
      open={!!editor}
      destroyOnHidden
      size="min(960px, 100vw)"
      rootClassName={s.drawer}
      onClose={() => abandon(onClose)}
      closable={!saving}
      keyboard={!saving}
      mask={{ closable: !saving }}
      title={
        <span className={s.drawerTitle}>
          <span className={s.brand}>
            <BankOutlined />
          </span>
          <span>
            {creating ? '新增机构' : canSave ? '编辑机构' : '机构详情'}
            {company && <small>{company}</small>}
          </span>
        </span>
      }
      footer={
        <div className={s.footer}>
          <Button onClick={() => abandon(onClose)} disabled={saving}>
            {canSave ? '取消' : '关闭'}
          </Button>
          {canSave ? (
            <Space wrap>
              {(review || (progress && step > 0)) && (
                <Button
                  disabled={saving}
                  icon={<ArrowLeftOutlined />}
                  onClick={() => {
                    if (review) confirm(undefined);
                    else next(step - 1);
                    fail('');
                    scroll();
                  }}
                >
                  上一步
                </Button>
              )}
              <Button
                type="primary"
                loading={saving}
                aria-label={
                  review ? (creating ? '确认创建' : '确认保存') : undefined
                }
                disabled={!!review?.result.blocked.length}
                onClick={submit}
              >
                {review ? (
                  creating ? (
                    '确认创建'
                  ) : (
                    '确认保存'
                  )
                ) : progress && step < 2 ? (
                  <>
                    下一步 <ArrowRightOutlined />
                  </>
                ) : workflow ? (
                  '核对并预览'
                ) : creating ? (
                  '创建机构'
                ) : (
                  '保存'
                )}
              </Button>
            </Space>
          ) : (
            !loading &&
            context?.can_edit && (
              <Button
                type="primary"
                onClick={() => {
                  editing(true);
                  if (!editableTabs.includes(tab)) show('basic');
                }}
              >
                编辑资料
              </Button>
            )
          )}
        </div>
      }
    >
      <div ref={panel} className={s.sections}>
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button
                size="small"
                onClick={() => abandon(() => retry((v) => v + 1))}
              >
                重新加载
              </Button>
            }
          />
        )}
        {loading ? (
          <Skeleton active />
        ) : creating && options && !options.can_create ? (
          <Alert type="warning" title="当前账号没有新增机构的权限" />
        ) : (
          (options || context) && (
            <>
              {progress && (
                <Steps
                  size="small"
                  current={phase}
                  orientation={mobile ? 'vertical' : 'horizontal'}
                  items={steps.map((title) => ({ title }))}
                />
              )}
              {!creating &&
                workflow &&
                !review &&
                (mobile ? (
                  <div role="tablist" className={s.mobileTabs}>
                    {tabItems.map((item) => (
                      <button
                        type="button"
                        key={item.key}
                        role="tab"
                        aria-selected={tab === item.key}
                        onClick={() => go(item.key)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <Tabs
                    className={s.tabs}
                    activeKey={tab}
                    items={tabItems}
                    onChange={(k) => go(k as Tab)}
                  />
                ))}
              {review && (
                <Confirmation
                  review={review.result}
                  reason={review.input.reason}
                  creating={creating}
                />
              )}
              <div hidden={!!review}>
                {org && company && tab === 'overview' && (
                  <Overview org={org} name={company} go={go} />
                )}
                {org &&
                  company &&
                  (tab === 'departments' || tab === 'people') && (
                    <Related
                      key={tab}
                      org={org}
                      company={company}
                      people={tab === 'people'}
                      refresh={() => {
                        onSaved();
                        retry((v) => v + 1);
                      }}
                    />
                  )}
                {org && company && tab === 'history' && (
                  <History company={company} />
                )}
                <ProForm<CompanyForm>
                  key={attempt}
                  form={form}
                  disabled={saving}
                  submitter={false}
                  onValuesChange={() => {
                    dirty.current = true;
                    fail('');
                  }}
                  onFinish={async () => {
                    if (!review) await submit();
                    return false;
                  }}
                >
                  {!workflow ? (
                    native(visible)
                  ) : (
                    <>
                      <div hidden={current !== 'basic'}>
                        <div className={s.sections}>
                          {native(visible.filter((f) => !finance.includes(f)))}
                          {extended && (
                            <Clinical
                              org={org}
                              edit={!!canSave}
                              basic
                              creating={creating}
                            />
                          )}
                        </div>
                      </div>
                      {extended && (
                        <div hidden={current !== 'medical'}>
                          <Clinical
                            org={org}
                            edit={!!canSave}
                            creating={creating}
                          />
                        </div>
                      )}
                      {extended && (
                        <div hidden={current !== 'business'}>
                          <Business
                            org={org}
                            edit={!!canSave}
                            creating={creating}
                          />
                        </div>
                      )}
                      {hasFinance && (
                        <div
                          className={s.finance}
                          hidden={
                            creating
                              ? extended && step !== 2
                              : tab !== 'finance'
                          }
                        >
                          {native(visible.filter((f) => finance.includes(f)))}
                        </div>
                      )}
                      {canSave && (!progress || step === 2) && (
                        <div className={s.reason}>
                          <ProFormText
                            label="办理依据"
                            name="reason"
                            placeholder="填写变更原因或审批依据"
                            rules={[
                              {
                                required: true,
                                whitespace: true,
                                message: '请填写办理依据',
                              },
                            ]}
                            fieldProps={{
                              maxLength: 200,
                              showCount: true,
                              'aria-label': '办理依据',
                            }}
                          />
                        </div>
                      )}
                    </>
                  )}
                </ProForm>
              </div>
            </>
          )
        )}
      </div>
    </Drawer>
  );
}
