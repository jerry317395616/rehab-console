import {
  CalendarOutlined,
  IdcardOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  ModalForm,
  ProDescriptions,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Badge,
  Button,
  Drawer,
  Empty,
  Grid,
  Select,
  Table,
  Tabs,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { ClinicalTitle } from '../PatientIntake/ClinicalSection';
import DirectorySearch from '../PatientIntake/DirectorySearch';
import IntakePanel from '../PatientIntake/IntakePanel';
import ui from '../PatientIntake/intake.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import PatientVisits from '../PatientVisits';
import { columns, displayChanges, labels } from './fields';
import PatientEditor, { type RegistrationEditContext } from './PatientEditor';
import * as S from './service';

const statusLabels: Record<string, string> = {
  Active: '在用',
  Disabled: '停用／待办理',
};

function archiveStatus(status: string) {
  return (
    <Badge
      status={status === 'Active' ? 'success' : 'default'}
      text={statusLabels[status] || status || '未记录'}
    />
  );
}

export default function PatientRegistration({
  actionHost,
  onRegister,
  onBooking,
  onOpenWorkstation,
}: {
  actionHost?: HTMLDivElement | null;
  onRegister?: (patient: import('../PatientVisits/service').Choice) => void;
  onBooking?: import('../PatientVisits/service').BookingLink;
  onOpenWorkstation?: (key: string) => void;
} = {}) {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const table = useRef<ActionType>(undefined);
  const [opts, setOpts] = useState<S.Options>();
  const [loadError, setLoadError] = useState('');
  const [listError, setListError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [filtered, setFiltered] = useState(false);
  const listRequest = useRef(0);
  const [editor, setEditor] = useState<{ context?: RegistrationEditContext }>();
  const editRequest = useRef(0);
  const detailRequest = useRef(0);
  const [selected, setSelected] = useState<S.Detail>();
  const [revealed, setRevealed] = useState<Record<string, string>>();
  const [revealOpen, setRevealOpen] = useState(false);
  const [tab, setTab] = useState('basic');
  const [visitPatient, setVisitPatient] = useState<{
    name: string;
    label: string;
    key?: string;
  }>();

  const fail = (e: unknown) => message.error(errorMessage(e));
  const load = () => {
    setLoadError('');
    S.options()
      .then(setOpts)
      .catch((e) => setLoadError(errorMessage(e)));
  };
  useEffect(() => {
    load();
  }, []);
  async function view(name: string) {
    const current = ++detailRequest.current;
    try {
      setRevealed(undefined);
      const result = await S.detail(name);
      if (current !== detailRequest.current) return;
      setSelected(result);
      setTab('basic');
    } catch (e) {
      fail(e);
    }
  }
  function closeDetail() {
    detailRequest.current += 1;
    setSelected(undefined);
    setRevealed(undefined);
    setRevealOpen(false);
  }
  async function edit(row?: S.Patient) {
    if (!opts || (row ? !row.can_edit : !opts.can_create)) return;
    const current = ++editRequest.current;
    try {
      const context = row ? await S.editContext(row.name) : undefined;
      if (current === editRequest.current) setEditor({ context });
    } catch (e) {
      if (current === editRequest.current) fail(e);
    }
  }
  const read = (key: string) => opts?.read_fields.includes(key);
  const register = opts?.can_read_visits ? onRegister : undefined;
  const showSex = read('sex');
  const showAge = read('dob');
  const demographicsTitle = [showSex && '性别', showAge && '年龄']
    .filter(Boolean)
    .join('／');
  function demographics(row: S.Patient) {
    const sex =
      opts?.genders.find((gender) => gender.value === row.sex)?.label ||
      row.sex;
    return [
      showSex && (sex || '未记录'),
      showAge && (row.age == null ? '未记录' : `${row.age}岁`),
    ]
      .filter(Boolean)
      .join('／');
  }
  const description = (keys: string[], row: S.Patient) => (
    <ProDescriptions
      column={screens.md ? 2 : 1}
      dataSource={{
        ...row,
        ...revealed,
        sex: opts?.genders.find((g) => g.value === row.sex)?.label || row.sex,
      }}
      columns={keys.filter(read).map((k) => ({
        title: labels[k],
        dataIndex: k,
        render: (_, r) => String(r[k] ?? '') || '—',
      }))}
    />
  );
  if (loadError)
    return (
      <Alert
        type="error"
        title={loadError}
        action={<Button onClick={load}>重试</Button>}
      />
    );
  return (
    <>
      <IntakePanel
        actionHost={actionHost}
        icon={<IdcardOutlined />}
        title="患者档案目录"
        context={opts?.site_today && `医院日期 ${opts.site_today}`}
        action={
          opts?.can_create && (
            <Button
              icon={<PlusOutlined aria-hidden="true" />}
              type="primary"
              onClick={() => edit()}
            >
              新增患者
            </Button>
          )
        }
      >
        {listError && (
          <Alert
            type="error"
            showIcon
            className={ui.notice}
            title={listError}
            action={
              <Button onClick={() => table.current?.reload()}>重新查询</Button>
            }
          />
        )}
        <div className={`${ui.toolbar} ${ui.directoryToolbar}`}>
          <DirectorySearch
            label="姓名、患者编号、证件或完整电话"
            onSearch={setKeyword}
            active={!!(keyword || status)}
            onReset={() => {
              setStatus('');
              setKeyword('');
            }}
          />
          <Select
            variant="outlined"
            className={ui.quickSelect}
            aria-label="档案状态"
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: '全部档案状态' },
              ...Object.entries(statusLabels).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
          <Button
            aria-label="刷新患者档案"
            title="刷新患者档案"
            icon={<ReloadOutlined />}
            onClick={() => table.current?.reload()}
          />
        </div>
        <ProTable<S.Patient, { keyword: string; status: string }>
          actionRef={table}
          rowKey="name"
          loading={!opts ? true : undefined}
          size="small"
          params={{ keyword, status }}
          search={false}
          toolBarRender={false}
          scroll={actionHost !== undefined ? { y: '100%' } : undefined}
          cardProps={{ styles: { body: { padding: 0 } } }}
          pagination={{
            defaultPageSize: 50,
            pageSizeOptions: [10, 20, 50, 100],
            showLessItems: true,
            showSizeChanger: !!screens.md,
            size: 'small',
            showTotal: (total) => `共 ${total} 份档案`,
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  listError
                    ? '患者档案加载失败'
                    : filtered
                      ? '当前筛选无匹配患者，调整条件后重新查询'
                      : '暂无可见患者档案'
                }
              />
            ),
          }}
          request={async (p) => {
            const current = ++listRequest.current;
            try {
              const result = await S.patients({
                keyword: p.keyword,
                status: p.status,
                current: p.current,
                page_size: p.pageSize,
              });
              if (current === listRequest.current) {
                setListError('');
                setFiltered(Boolean(p.keyword || p.status));
              }
              return result;
            } catch (e) {
              if (current === listRequest.current)
                setListError(errorMessage(e));
              return { data: [], total: 0, success: false };
            }
          }}
          columns={[
            {
              title: '患者姓名',
              dataIndex: 'patient_name',
              search: false,
              render: (_, row) => (
                <div className={ui.patientInfo}>
                  <div className={ui.patientLine}>
                    <Button
                      type="link"
                      className={ui.patientLink}
                      onClick={() => view(row.name)}
                    >
                      {row.patient_name || row.name}
                    </Button>
                    {!screens.md && archiveStatus(row.status)}
                  </div>
                  {!screens.lg && (
                    <small className={ui.meta}>患者编号 {row.name}</small>
                  )}
                  {!screens.md && demographicsTitle && (
                    <small className={ui.meta}>{demographics(row)}</small>
                  )}
                </div>
              ),
            },
            {
              title: '患者编号',
              dataIndex: 'name',
              hideInTable: !screens.lg,
              className: ui.identifier,
            },
            {
              title: demographicsTitle,
              key: 'demographics',
              hideInTable: !screens.md || !demographicsTitle,
              className: ui.identifier,
              render: (_, row) => demographics(row),
            },
            {
              title: '手机号',
              dataIndex: 'mobile',
              search: false,
              hideInTable: !screens.md || !read('mobile'),
              className: ui.identifier,
              render: (_, row) => row.mobile || '未记录',
            },
            {
              title: '证件登记情况',
              dataIndex: 'identity_state',
              search: false,
              hideInTable: !screens.md || !read('uid'),
              render: (_, row) => row.identity_state || '未记录',
            },
            {
              title: '档案状态',
              hideInTable: !screens.md,
              dataIndex: 'status',
              render: (_, row) => archiveStatus(row.status),
            },
            {
              title: '操作',
              valueType: 'option',
              width: screens.md && register ? 184 : 108,
              render: (_, row) => (
                <div className={ui.actions}>
                  {register && row.status === 'Active' && (
                    <Button
                      size={screens.md ? 'small' : 'middle'}
                      type="primary"
                      ghost
                      onClick={() =>
                        register({
                          value: row.name,
                          label: row.patient_name || row.name,
                        })
                      }
                    >
                      登记就诊
                    </Button>
                  )}
                  <Button
                    size={screens.md ? 'small' : 'middle'}
                    type="link"
                    onClick={() => view(row.name)}
                  >
                    查看
                  </Button>
                  {row.can_edit && (
                    <Button
                      size={screens.md ? 'small' : 'middle'}
                      type="link"
                      onClick={() => edit(row)}
                    >
                      修改
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </IntakePanel>
      {editor && opts && (
        <PatientEditor
          options={opts}
          context={editor.context}
          allowContinue={!editor.context && !!register}
          onClose={() => setEditor(undefined)}
          onViewPatient={view}
          onSaved={(patient, continueVisit) => {
            setEditor(undefined);
            if (continueVisit && register) {
              register(patient);
              return;
            }
            table.current?.reload();
            void view(patient.value);
          }}
        />
      )}
      <Drawer
        title={
          <ClinicalTitle icon={<IdcardOutlined />}>患者档案详情</ClinicalTitle>
        }
        open={!!selected}
        size={screens.md ? 860 : '100%'}
        onClose={closeDetail}
        extra={<Button onClick={closeDetail}>关闭</Button>}
        destroyOnHidden
      >
        {selected && (
          <>
            <PatientIdentity
              name={selected.row.patient_name}
              patient={selected.row.name}
              extra={
                selected.row.can_reveal && (
                  <Button onClick={() => setRevealOpen(true)}>
                    查看敏感资料
                  </Button>
                )
              }
            />
            <Tabs
              activeKey={tab}
              onChange={setTab}
              items={[
                {
                  key: 'basic',
                  label: '基本资料',
                  children: (
                    <>
                      {description(
                        [
                          'first_name',
                          'middle_name',
                          'last_name',
                          'sex',
                          'dob',
                          'rehab_id_type',
                          'rehab_id_country',
                          'uid',
                          'rehab_registration_source',
                          'rehab_registration_note',
                        ],
                        selected.row,
                      )}
                      <Alert
                        type="info"
                        title="证件登记不等同于身份已核验。档案启停状态沿用原生患者管理规则。"
                      />
                    </>
                  ),
                },
                {
                  key: 'contact',
                  label: '联系方式',
                  children: description(
                    [
                      'mobile',
                      'phone',
                      'email',
                      'rehab_contact_name',
                      'rehab_contact_relation',
                      'rehab_contact_phone',
                      'rehab_registration_address',
                    ],
                    selected.row,
                  ),
                },
                {
                  key: 'visits',
                  label: '就诊来源',
                  children: (
                    <>
                      <Alert type="info" title={selected.notice} />
                      {opts?.can_read_visits && (
                        <Button
                          onClick={() =>
                            setVisitPatient({
                              name: selected.row.name,
                              label: selected.row.patient_name,
                            })
                          }
                        >
                          管理本患者就诊
                        </Button>
                      )}
                      <Table
                        size="small"
                        rowKey={(r) => `${r.kind}:${r.name}`}
                        scroll={{ x: 650 }}
                        dataSource={selected.visits}
                        columns={[
                          {
                            title: '类型',
                            dataIndex: 'kind',
                            render: (v) =>
                              v === 'Patient Encounter' ? '门诊' : '住院',
                          },
                          { title: '记录编号', dataIndex: 'name' },
                          { title: '机构', dataIndex: 'company' },
                          { title: '科室', dataIndex: 'department' },
                          { title: '日期', dataIndex: 'date' },
                          {
                            title: '操作',
                            render: (_, r) => (
                              <Button
                                type="link"
                                onClick={() =>
                                  setVisitPatient({
                                    name: selected.row.name,
                                    label: selected.row.patient_name,
                                    key:
                                      (r.kind === 'Patient Encounter'
                                        ? 'pe:'
                                        : 'ip:') + r.name,
                                  })
                                }
                              >
                                查看就诊
                              </Button>
                            ),
                          },
                        ]}
                        locale={{
                          emptyText: (
                            <Empty description="暂无可读取的就诊来源" />
                          ),
                        }}
                      />
                    </>
                  ),
                },
                {
                  key: 'history',
                  label: '操作记录',
                  children: (
                    <Table
                      size="small"
                      rowKey="name"
                      scroll={{ x: 650 }}
                      dataSource={selected.history}
                      columns={[
                        { title: '操作', dataIndex: 'action' },
                        { title: '操作人', dataIndex: 'actor' },
                        { title: '时间', dataIndex: 'creation' },
                        { title: '原因', dataIndex: 'reason' },
                      ]}
                      expandable={{
                        expandedRowRender: (r) => (
                          <Table
                            size="small"
                            rowKey="field"
                            columns={columns}
                            dataSource={displayChanges(
                              r.changes,
                              opts?.genders ?? [],
                            )}
                            pagination={false}
                          />
                        ),
                      }}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
      </Drawer>
      <ModalForm
        scrollToFirstError={{ focus: true }}
        title={
          <ClinicalTitle icon={<SafetyOutlined />}>查看敏感资料</ClinicalTitle>
        }
        open={revealOpen}
        onOpenChange={setRevealOpen}
        modalProps={{ destroyOnHidden: true }}
        onFinish={async (v) => {
          try {
            if (!selected) return false;
            const current = detailRequest.current;
            const result = await S.reveal(selected.row.name, v.reason);
            if (current !== detailRequest.current) return false;
            setRevealed(result);
            setRevealOpen(false);
            return true;
          } catch (e) {
            fail(e);
            return false;
          }
        }}
      >
        {selected && (
          <PatientIdentity
            name={selected.row.patient_name}
            patient={selected.row.name}
            spaced
          />
        )}
        <Alert
          showIcon
          type="info"
          title="本次查看将记录操作人、时间和理由。关闭患者详情后恢复脱敏。"
        />
        <ProFormTextArea
          name="reason"
          label="查看理由"
          rules={[{ required: true, whitespace: true }]}
          fieldProps={{ maxLength: 1000 }}
        />
      </ModalForm>
      <Drawer
        title={
          <ClinicalTitle icon={<CalendarOutlined />}>本患者就诊</ClinicalTitle>
        }
        size={screens.md ? 1200 : '100%'}
        open={!!visitPatient}
        onClose={() => setVisitPatient(undefined)}
        destroyOnHidden
      >
        {visitPatient && (
          <PatientVisits
            key={`${visitPatient.name}:${visitPatient.key}`}
            patient={visitPatient.name}
            patientLabel={visitPatient.label}
            initialKey={visitPatient.key}
            onBooking={onBooking}
            onOpenWorkstation={onOpenWorkstation}
          />
        )}
      </Drawer>
    </>
  );
}
