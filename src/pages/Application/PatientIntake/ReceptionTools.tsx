import {
  DesktopOutlined,
  QrcodeOutlined,
  ReloadOutlined,
  ScanOutlined,
} from '@ant-design/icons';
import {
  ModalForm,
  ProCard,
  type ProColumns,
  ProFormCheckbox,
  ProFormRadio,
  ProFormSelect,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Grid,
  Modal,
  Popconfirm,
  QRCode,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import type { Choice, Options, Row } from '../PatientVisits/service';
import { ClinicalTitle } from './ClinicalSection';
import type { Flow } from './QueueActions';
import css from './ReceptionTools.module.css';

type Dept = { company: string; department: string };
type Purpose = 'register' | 'arrive' | 'screen';
type Grant = { kind: Purpose; token: string; until: number };
type Entry = {
  name: string;
  code: string;
  his: boolean;
  patient_name: string;
  created: string;
  expired: boolean;
};
type Result = { rows: Entry[]; more: boolean; his: boolean };
type Review = {
  number: string;
  profile: { first_name: string; sex: string; dob: string };
  possible: boolean;
  candidates: Choice[];
  known: boolean;
  create: boolean;
  stamp: string;
  visit_type?: string;
  appointment_type?: string;
  practitioner?: string;
};
type Values = {
  confirm: boolean;
  patient?: string;
  reason: string;
  duplicates?: boolean;
  practitioner?: string;
  appointment_type?: string;
  visit_type?: string;
};
const tool = <T,>(method: string, data: object) =>
  post<T>('intake_hub', method, data);
const title = {
  arrive: '扫码签到',
  register: '自助预登记',
  screen: '门诊叫号屏',
};
const gender: Record<string, string> = {
  Female: '女',
  Male: '男',
  Other: '其他',
};

function Pass({
  kind,
  context,
  record,
  closed,
}: {
  kind: Purpose;
  context: Dept;
  record?: Row & { flow?: Flow };
  closed?: () => void;
}) {
  const { message } = App.useApp();
  const [busy, spin] = useState(false);
  const [grant, put] = useState<Grant>();
  const [seconds, left] = useState(0);
  const [error, fail] = useState('');
  const running = useRef(false);
  const screen = kind === 'screen';
  const close = () => {
    put(undefined);
    closed?.();
  };
  useEffect(() => {
    if (!grant) return;
    const tick = () =>
      left(Math.max(0, Math.ceil((grant.until - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [grant]);
  async function create(revoke = false) {
    if (running.current) return;
    running.current = true;
    spin(true);
    fail('');
    try {
      const issued = await post<{ token: string; seconds: number }>(
        'intake_pass',
        'issue',
        {
          ...context,
          kind,
          revoke,
          ...(record
            ? {
                key: record.key,
                modified: record.modified,
                version: record.flow?.version || '',
              }
            : {}),
        },
      );
      if (revoke) {
        message.success('服务码已停用');
        close();
        return;
      }
      if (!issued?.token) throw Error('没有取得服务码');
      left(issued.seconds);
      put({
        kind,
        token: issued.token,
        until: Date.now() + issued.seconds * 1000,
      });
    } catch (e) {
      if (grant) fail(errorMessage(e));
      else message.error(errorMessage(e));
    } finally {
      spin(false);
      running.current = false;
    }
  }
  const link = grant
    ? `${window.location.origin}/console/reception#${grant.token}`
    : '';
  const active = !!grant && seconds > 0;
  return (
    <>
      <Button
        size={record ? 'small' : 'middle'}
        type={record ? 'link' : 'default'}
        loading={busy}
        onClick={() => create()}
        icon={
          screen ? (
            <DesktopOutlined />
          ) : record ? (
            <ScanOutlined />
          ) : (
            <QrcodeOutlined />
          )
        }
      >
        {record ? '扫码签到' : screen ? '生成叫号屏' : '生成预登记码'}
      </Button>
      {!record && (
        <Popconfirm
          title={
            screen
              ? '停用本科室当前叫号屏？'
              : '停用本人在本科室签发的预登记码？'
          }
          onConfirm={() => create(true)}
        >
          <Button size="small" type="link" disabled={busy}>
            停用
          </Button>
        </Popconfirm>
      )}
      <Modal
        title={
          <ClinicalTitle icon={<QrcodeOutlined />}>
            {' '}
            {title[kind]}
          </ClinicalTitle>
        }
        width={440}
        open={!!grant}
        onCancel={close}
        destroyOnHidden
        footer={
          <Space wrap>
            <Button disabled={busy} onClick={close}>
              关闭
            </Button>
            {active && (
              <Button danger loading={busy} onClick={() => create(true)}>
                停用服务码
              </Button>
            )}
            {screen && active ? (
              <Button
                type="primary"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
              >
                打开叫号屏
              </Button>
            ) : (
              <Button type="primary" loading={busy} onClick={() => create()}>
                重新生成
              </Button>
            )}
          </Space>
        }
      >
        <div className={css.code}>
          <strong>
            {context.company} · {context.department}
          </strong>
          {record && (
            <span>
              核对患者　{record.patient_name} · {record.name}
            </span>
          )}
          {active ? (
            <QRCode value={link} size={212} errorLevel="M" />
          ) : (
            <Tag>服务码已到期</Tag>
          )}
          {active && (
            <span>
              剩余 {Math.floor(seconds / 60)} 分 {seconds % 60} 秒 · 当日有效
            </span>
          )}
          {active && screen && (
            <Typography.Text copyable={{ text: link }}>
              复制专用屏幕链接
            </Typography.Text>
          )}
        </div>
        <Alert
          showIcon
          type="info"
          title={
            screen
              ? '在候诊区专用设备打开，勿公开链接。生成新链接后，旧屏幕停止刷新。'
              : record
                ? '只供本次就诊患者扫码。患者填写姓名并确认到诊后获取候诊号。'
                : '一人一码。患者填表提交后请在待核对列表办理。再次生成会让本人在本科室的旧码失效。'
          }
        />
        {error && <Alert type="error" title={error} />}
      </Modal>
    </>
  );
}

export function ScanVisit({
  row,
  refresh,
}: {
  row: Row & { flow?: Flow };
  refresh: () => void;
}) {
  return row.department ? (
    <Pass
      kind="arrive"
      context={{ company: row.company, department: row.department }}
      record={row}
      closed={refresh}
    />
  ) : null;
}

function Handle({
  entry,
  detail,
  opts,
  context,
  done,
}: {
  entry: Entry;
  detail?: Review;
  opts: Options;
  context: Dept;
  done: (ok: boolean) => void;
}) {
  const { message } = App.useApp();
  const [error, fail] = useState('');
  const [newPatient, choose] = useState(false);
  const busy = useRef(false);
  const rejecting = !detail;
  const disabled = !!detail && !detail.create && !detail.candidates.length;
  return (
    <ModalForm<Values>
      title={
        <ClinicalTitle icon={<QrcodeOutlined />}>
          {' '}
          {rejecting ? '退回登记' : '核对身份并登记就诊'}
        </ClinicalTitle>
      }
      open
      width={610}
      modalProps={{ mask: { closable: false }, destroyOnHidden: true }}
      onOpenChange={(open) => {
        if (!open && !busy.current) done(false);
      }}
      initialValues={
        detail?.known ? { patient: detail.candidates[0]?.value } : {}
      }
      submitter={{
        searchConfig: { submitText: rejecting ? '确认退回' : '确认登记' },
        submitButtonProps: { danger: rejecting, disabled },
      }}
      onValuesChange={(change) => {
        if ('patient' in change) choose(change.patient === '__create__');
      }}
      onFinish={async (v) => {
        if (busy.current) return false;
        busy.current = true;
        fail('');
        try {
          const response = await tool<{ status: string; key?: string }>(
            'resolve',
            {
              name: entry.name,
              stamp: detail?.stamp,
              action: rejecting ? 'reject' : 'accept',
              ...v,
              patient: v.patient === '__create__' ? '' : v.patient,
            },
          );
          if (!rejecting && !response.key) throw Error('请核对办理结果');
          message.success(
            rejecting
              ? '已退回登记'
              : `已登记 · ${response.key?.slice(3)}，可在候诊管理签到`,
          );
          done(true);
          return true;
        } catch (e) {
          fail(errorMessage(e));
          return false;
        } finally {
          busy.current = false;
        }
      }}
    >
      <div className={css.summary}>
        <div>
          <strong>{entry.patient_name}</strong>{' '}
          {detail && (
            <span>
              {' '}
              · {gender[detail.profile.sex] || detail.profile.sex} ·{' '}
              {detail.profile.dob}
            </span>
          )}
        </div>
        <div>
          {context.company} · {context.department}
        </div>
        <div>
          {entry.his ? 'HIS 挂号' : '自助预登记'}　{entry.code}
        </div>
      </div>
      {detail && (
        <>
          <ProFormRadio.Group
            name="patient"
            label="患者档案"
            options={[
              ...detail.candidates,
              ...(detail.create
                ? [{ value: '__create__', label: '新建患者档案' }]
                : []),
            ]}
            rules={[{ required: true, message: '请核对并选择患者档案' }]}
          />
          {disabled && (
            <Alert
              type="warning"
              title="没有可选择的档案或建档权限，请到患者档案核实。"
            />
          )}
          {detail.possible && newPatient && (
            <ProFormCheckbox name="duplicates" rules={confirmRules}>
              已核对同名或相似档案，确认需要新建
            </ProFormCheckbox>
          )}
          {entry.his ? (
            <>
              <Descriptions
                size="small"
                column={2}
                items={[
                  {
                    key: 'doctor',
                    label: '医生编号',
                    children: detail.practitioner,
                  },
                  {
                    key: 'kind',
                    label: '接诊类型',
                    children: detail.appointment_type,
                  },
                  { key: 'visit', label: '诊次', children: detail.visit_type },
                ]}
              />
              <Alert
                type="info"
                showIcon
                title={
                  detail.known
                    ? '沿用已核实的患者主索引绑定'
                    : '首次关联主索引，请核对院内身份凭证。确认后绑定所选档案。'
                }
              />
            </>
          ) : (
            <>
              <ProFormSelect
                name="practitioner"
                label="接诊医生"
                showSearch
                request={async ({ keyWords }) =>
                  tool<Choice[]>('doctors', {
                    name: entry.name,
                    keyword: keyWords || '',
                  })
                }
                rules={[{ required: true }]}
              />
              <ProFormSelect
                name="appointment_type"
                label="接诊类型"
                options={opts.appointment_types}
                rules={[{ required: true }]}
              />
              <ProFormRadio.Group
                name="visit_type"
                label="诊次"
                options={['初诊', '复诊']}
                rules={[{ required: true }]}
              />
            </>
          )}
        </>
      )}
      <ProFormTextArea
        name="reason"
        label={rejecting ? '退回原因' : '就诊原因'}
        fieldProps={{
          rows: 2,
          maxLength: 500,
          'aria-label': rejecting ? '退回原因' : '就诊原因',
        }}
        rules={[{ required: true, whitespace: true }]}
      />
      <ProFormCheckbox name="confirm" rules={confirmRules}>
        {rejecting
          ? '已核对申请，确认退回'
          : '已现场核对本人身份、挂号信息及就诊科室'}
      </ProFormCheckbox>
      {error && (
        <Alert
          type="error"
          title={error}
          description="请核对办理结果、患者档案和已有就诊，遇到资料变化请刷新。"
        />
      )}
    </ModalForm>
  );
}
const confirmRules = [
  {
    validator: (_: unknown, value: boolean) =>
      value ? Promise.resolve() : Promise.reject(new Error('请先核对并确认')),
  },
];

function Inbox({
  context,
  opts,
  refresh,
}: {
  context: Dept;
  opts: Options;
  refresh: () => void;
}) {
  const wide = Grid.useBreakpoint().md;
  const [view, set] = useState<Result>();
  const [page, turn] = useState(1);
  const [revision, bump] = useState(0);
  const reload = () => bump((v) => v + 1);
  const [busy, spin] = useState(false);
  const [error, fail] = useState('');
  const [current, select] = useState<{ entry: Entry; detail?: Review }>();
  const seq = useRef(0);
  useEffect(() => {
    let live = true;
    spin(true);
    fail('');
    tool<Result>('inbox', { ...context, page })
      .then((result) => {
        if (live) {
          if (!result.rows.length && page > 1) turn(page - 1);
          else set(result);
        }
      })
      .catch((e) => {
        if (live) {
          fail(errorMessage(e));
          set(undefined);
        }
      })
      .finally(() => {
        if (live) spin(false);
      });
    return () => {
      live = false;
      seq.current++;
    };
  }, [revision, page, context.company, context.department]);
  async function handle(entry: Entry) {
    const id = ++seq.current;
    spin(true);
    fail('');
    try {
      const detail = await tool<Review>('inspect', { name: entry.name });
      if (id !== seq.current) return;
      if (
        detail.number !== entry.code ||
        detail.profile.first_name !== entry.patient_name
      ) {
        fail('登记来源已变化，请刷新待核对列表。');
        return;
      }
      select({ entry, detail });
    } catch (e) {
      if (id === seq.current) fail(errorMessage(e));
    } finally {
      if (id === seq.current) spin(false);
    }
  }
  const columns: ProColumns<Entry>[] = [
    {
      title: '登记信息',
      render: (_, r) => (
        <div>
          <b>{r.patient_name}</b>
          <div>{r.code}</div>
          {!wide && <small>{r.created.slice(5, 16)}</small>}
        </div>
      ),
    },
    {
      title: '来源',
      width: 98,
      render: (_, r) => (
        <Tag color={r.his ? 'blue' : 'cyan'}>{r.his ? 'HIS' : '自助'}</Tag>
      ),
    },
    {
      title: '提交时间',
      hideInTable: !wide,
      render: (_, r) => r.created.slice(0, 16),
    },
    {
      title: '操作',
      width: wide ? 150 : 90,
      render: (_, r) => (
        <Space wrap size={2}>
          {r.expired ? (
            <Tag>已跨日</Tag>
          ) : (
            <Button
              type="primary"
              size="small"
              disabled={busy}
              onClick={() => handle(r)}
            >
              核对登记
            </Button>
          )}
          <Button
            type="link"
            size="small"
            disabled={busy}
            onClick={() => select({ entry: r })}
          >
            退回
          </Button>
        </Space>
      ),
    },
  ];
  return (
    <>
      <div className={css.tools}>
        <ProCard title="自助预登记" variant="outlined" size="small">
          <p>现场扫码填表，提交后刷新下方列表核对。</p>
          <Pass context={context} kind="register" closed={reload} />
        </ProCard>
        <ProCard title="候诊区叫号屏" variant="outlined" size="small">
          <p>按科室展示候诊号，每 5 秒更新。</p>
          <Pass context={context} kind="screen" />
        </ProCard>
      </div>
      <ProCard
        variant="outlined"
        title="待核对登记"
        size="small"
        extra={
          <Button icon={<ReloadOutlined />} loading={busy} onClick={reload}>
            刷新
          </Button>
        }
      >
        <p>
          自助资料暂存 2 小时，正式登记需现场核对。
          {view && (
            <Tag>{view.his ? '已配置 HIS 来源' : '未配置 HIS 来源'}</Tag>
          )}
        </p>
        {error && <Alert type="error" title={error} />}
        <ProTable<Entry>
          size="small"
          cardProps={false}
          rowKey="name"
          search={false}
          options={false}
          toolBarRender={false}
          columns={columns}
          dataSource={view?.rows || []}
          loading={busy}
          pagination={false}
          locale={{
            emptyText: (
              <Empty
                description="暂无待核对的登记"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ),
          }}
        />
        {(page > 1 || view?.more) && (
          <Space>
            <Button
              disabled={page === 1 || busy}
              onClick={() => turn(page - 1)}
            >
              上一页
            </Button>
            {page}
            <Button
              disabled={!view?.more || busy}
              onClick={() => turn(page + 1)}
            >
              下一页
            </Button>
          </Space>
        )}
      </ProCard>
      {current && (
        <Handle
          {...current}
          opts={opts}
          context={context}
          done={(ok) => {
            select(undefined);
            if (ok) {
              reload();
              refresh();
            }
          }}
        />
      )}
    </>
  );
}

export default function ReceptionTools({
  opts,
  initial,
  refresh,
}: {
  opts: Options;
  initial: Dept;
  refresh: () => void;
}) {
  const [open, show] = useState(false);
  const permitted = opts.intake_scope;
  const departments = opts.departments.filter(
    (o) => !permitted || permitted.departments.includes(o.value),
  );
  const companies = opts.companies.filter(
    (o) => !permitted || o.value === permitted.company,
  );
  const [context, change] = useState<Dept>({ company: '', department: '' });
  const preset = (list: Choice[], v: string) =>
    list.find((o) => o.value === v)?.value ||
    (list.length === 1 ? list[0].value : '');
  return (
    <>
      <Button
        icon={<QrcodeOutlined />}
        onClick={() => {
          change({
            company: preset(companies, initial.company),
            department: preset(departments, initial.department),
          });
          show(true);
        }}
      >
        接待服务
      </Button>
      <Drawer
        open={open}
        size="min(820px, 100%)"
        title={
          <ClinicalTitle icon={<QrcodeOutlined />}> 接待服务</ClinicalTitle>
        }
        destroyOnHidden
        onClose={() => show(false)}
      >
        <div className={css.controls}>
          <Select
            aria-label="接待机构"
            showSearch
            placeholder="选择机构"
            options={companies}
            value={context.company || undefined}
            onChange={(company) => change({ company, department: '' })}
          />
          <Select
            aria-label="接待科室"
            showSearch
            placeholder="选择科室"
            options={departments}
            disabled={!context.company}
            value={context.department || undefined}
            onChange={(department) => change({ ...context, department })}
          />
        </div>
        {context.company && context.department ? (
          <Inbox
            key={JSON.stringify(context)}
            context={context}
            opts={opts}
            refresh={refresh}
          />
        ) : (
          <Empty
            description="选择机构和接待科室后办理"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        )}
      </Drawer>
    </>
  );
}
