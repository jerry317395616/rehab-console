import { CalendarOutlined, FileSearchOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Drawer,
  Grid,
  Input,
  Space,
  Table,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import {
  ClinicalSection,
  ClinicalTitle,
} from '../PatientIntake/ClinicalSection';
import styles from '../PatientIntake/clinical.module.css';
import ui from '../PatientIntake/intake.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import { sexLabel } from '../PatientRegistration/fields';
import PatientEditor from '../PatientRegistration/PatientEditor';
import * as P from '../PatientRegistration/service';
import * as S from './service';
import VisitSteps from './VisitSteps';

type Props = {
  open: boolean;
  today: string;
  initialKeyword?: string;
  fixedPatient?: string;
  patientLabel?: string;
  allowRegistration: boolean;
  onClose: () => void;
  onCreate: (patient: S.Choice) => void;
  onContinue: (key: string) => void;
  onBooking?: S.BookingLink;
};

export default function VisitIntake({
  open,
  today,
  fixedPatient,
  initialKeyword = '',
  patientLabel,
  allowRegistration,
  onClose,
  onCreate,
  onContinue,
  onBooking,
}: Props) {
  const screens = Grid.useBreakpoint();
  const [keyword, setKeyword] = useState(initialKeyword);
  const [results, setResults] = useState<{
    data: P.Patient[];
    total: number;
    current: number;
  }>();
  const [selected, setSelected] = useState<S.Choice>();
  const [currentVisits, setCurrentVisits] = useState<{
    data: S.Row[];
    total: number;
    current: number;
  }>();
  const [registrationOptions, setRegistrationOptions] = useState<P.Options>();
  const [optionsError, setOptionsError] = useState('');
  const [retryOptions, setRetryOptions] = useState(0);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!allowRegistration || fixedPatient) return;
    let active = true;
    P.options()
      .then((options) => {
        if (active) {
          setRegistrationOptions(options);
          setOptionsError('');
        }
      })
      .catch((e) => {
        if (active) setOptionsError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [allowRegistration, fixedPatient, retryOptions]);

  async function search(current = 1) {
    const term = keyword.trim();
    if (!term) return;
    const id = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const found = await P.patients({
        keyword: term,
        status: 'Active',
        current,
        page_size: 10,
      });
      if (generation.current === id) setResults({ ...found, current });
    } catch (e) {
      if (generation.current === id) {
        setResults(undefined);
        setError(errorMessage(e));
      }
    } finally {
      if (generation.current === id) setLoading(false);
    }
  }

  async function choose(patient: S.Choice, current = 1) {
    const id = ++generation.current;
    setSelected(patient);
    setCurrentVisits(undefined);
    setLoading(true);
    setError('');
    try {
      const found = await S.visits({
        patient: patient.value,
        kind: 'outpatient',
        view: 'current',
        date_from: today,
        date_to: today,
        current,
        page_size: 10,
      });
      if (generation.current !== id) return;
      setCurrentVisits({ ...found, current });
      if (!found.total) onCreate(patient);
    } catch (e) {
      if (generation.current === id) setError(errorMessage(e));
    } finally {
      if (generation.current === id) setLoading(false);
    }
  }
  useEffect(() => {
    if (fixedPatient)
      void choose({ value: fixedPatient, label: patientLabel || fixedPatient });
  }, [fixedPatient, patientLabel, today]);

  const visitActions = (row: S.Row) => (
    <Space wrap size={0}>
      <Button type="link" size="small" onClick={() => onContinue(row.key)}>
        继续本次就诊
      </Button>
      {onBooking && (
        <Button
          type="link"
          size="small"
          onClick={() =>
            onBooking({ patient: row.patient, company: row.company })
          }
        >
          查看治疗预约
        </Button>
      )}
    </Space>
  );
  return (
    <>
      <Drawer
        title={
          <ClinicalTitle icon={<CalendarOutlined />}>登记就诊</ClinicalTitle>
        }
        classNames={{ body: ui.editorBody }}
        size={screens.md ? 840 : '100%'}
        open={open && !creating}
        onClose={onClose}
      >
        <VisitSteps current={0} />
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {!selected ? (
            <ClinicalSection title="查找患者档案" icon={<FileSearchOutlined />}>
              <div className={styles.workspace}>
                <Input.Search
                  aria-label="查找患者"
                  placeholder="姓名、手机号或患者编号"
                  enterButton="查找患者"
                  autoFocus
                  autoComplete="off"
                  allowClear
                  value={keyword}
                  maxLength={120}
                  loading={loading}
                  onChange={(e) => {
                    generation.current++;
                    setKeyword(e.target.value);
                    setResults(undefined);
                    setLoading(false);
                    setError('');
                  }}
                  onSearch={() => search()}
                />
                {!results && !error && !loading && (
                  <Typography.Text type="secondary">
                    先查找已有档案。同名患者可用院内编号和出生日期区分。
                  </Typography.Text>
                )}
                {results && (
                  <Table<P.Patient>
                    rowKey="name"
                    size="small"
                    dataSource={results.data}
                    loading={loading}
                    scroll={screens.md ? { x: 520 } : undefined}
                    locale={{ emptyText: '未找到匹配的启用患者档案' }}
                    pagination={{
                      current: results.current,
                      pageSize: 10,
                      total: results.total,
                      showSizeChanger: false,
                      onChange: search,
                    }}
                    columns={[
                      ...(screens.md
                        ? [
                            { title: '患者姓名', dataIndex: 'patient_name' },
                            { title: '患者编号', dataIndex: 'name' },
                            {
                              title: '性别',
                              dataIndex: 'sex',
                              render: (sex: unknown) =>
                                sexLabel(sex, registrationOptions?.genders) ||
                                '—',
                            },
                            { title: '出生日期', dataIndex: 'dob' },
                          ]
                        : [
                            {
                              title: '患者档案',
                              render: (_: unknown, row: P.Patient) => (
                                <div className={styles.rowIdentity}>
                                  <strong>{row.patient_name}</strong>
                                  <small>{row.name}</small>
                                  <small>
                                    {[
                                      sexLabel(
                                        row.sex,
                                        registrationOptions?.genders,
                                      ),
                                      row.dob,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </small>
                                </div>
                              ),
                            },
                          ]),
                      {
                        title: '操作',
                        render: (_, r) => (
                          <Button
                            type="link"
                            onClick={() =>
                              choose({ value: r.name, label: r.patient_name })
                            }
                          >
                            选择患者
                          </Button>
                        ),
                      },
                    ]}
                  />
                )}
                {results &&
                  allowRegistration &&
                  registrationOptions?.can_create && (
                    <Button
                      type={results.total ? 'default' : 'primary'}
                      onClick={() => setCreating(true)}
                    >
                      新建患者档案
                    </Button>
                  )}
                {results && allowRegistration && optionsError && (
                  <Alert
                    type="warning"
                    title={optionsError}
                    action={
                      <Button onClick={() => setRetryOptions((v) => v + 1)}>
                        重新读取建档权限
                      </Button>
                    }
                  />
                )}
              </div>
            </ClinicalSection>
          ) : (
            <>
              <PatientIdentity
                name={
                  selected.label === selected.value ? undefined : selected.label
                }
                patient={selected.value}
                extra={
                  !fixedPatient && (
                    <Button
                      type="link"
                      onClick={() => {
                        generation.current++;
                        setSelected(undefined);
                        setCurrentVisits(undefined);
                        setLoading(false);
                        setError('');
                      }}
                    >
                      更换患者
                    </Button>
                  )
                }
              />
              {loading && (
                <Typography.Text>
                  正在查询该患者当日的未完成门诊…
                </Typography.Text>
              )}
              {currentVisits && (
                <>
                  {currentVisits.total > 0 && (
                    <>
                      <Alert
                        type="info"
                        title="该患者当日已有未完成的门诊，请核对就诊目的"
                      />
                      <Table<S.Row>
                        rowKey="key"
                        size="small"
                        dataSource={currentVisits.data}
                        showHeader={screens.md}
                        tableLayout="fixed"
                        pagination={{
                          current: currentVisits.current,
                          pageSize: 10,
                          total: currentVisits.total,
                          showSizeChanger: false,
                          onChange: (current) => choose(selected, current),
                        }}
                        columns={
                          !screens.md
                            ? [
                                {
                                  title: '当日就诊',
                                  render: (_, r) => (
                                    <div className={styles.rowIdentity}>
                                      <strong>
                                        {r.time} · {r.department || '—'}
                                      </strong>
                                      <span>
                                        {r.company} ·{' '}
                                        {r.practitioner_name || '—'}
                                      </span>
                                      <small>
                                        就诊编号 {r.name} · {S.visitLabel(r)}
                                      </small>
                                      {visitActions(r)}
                                    </div>
                                  ),
                                },
                              ]
                            : [
                                { title: '时间', dataIndex: 'time' },
                                { title: '机构', dataIndex: 'company' },
                                { title: '科室', dataIndex: 'department' },
                                {
                                  title: '接诊医生',
                                  dataIndex: 'practitioner_name',
                                },
                                {
                                  title: '就诊编号与状态',
                                  width: 132,
                                  render: (_, r) => (
                                    <div>
                                      {r.name}
                                      <br />
                                      {S.visitLabel(r)}
                                    </div>
                                  ),
                                },
                                {
                                  title: '操作',
                                  width: 120,
                                  render: (_, r) => visitActions(r),
                                },
                              ]
                        }
                      />
                    </>
                  )}
                  <Button onClick={() => onCreate(selected)}>
                    {currentVisits.total ? '另建一次门诊' : '填写本次门诊'}
                  </Button>
                </>
              )}
            </>
          )}
          {error && (
            <Alert
              type="error"
              title={error}
              action={
                <Button
                  onClick={() => (selected ? choose(selected) : search())}
                >
                  重试
                </Button>
              }
            />
          )}
        </Space>
      </Drawer>
      {creating && allowRegistration && registrationOptions?.can_create && (
        <PatientEditor
          options={registrationOptions}
          allowContinue
          initialSearch={keyword}
          onClose={() => setCreating(false)}
          onSaved={(patient, continueVisit) => {
            setCreating(false);
            if (continueVisit) void choose(patient);
            else onClose();
          }}
        />
      )}
    </>
  );
}
