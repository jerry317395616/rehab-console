import { Alert, Button, Space, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import * as S from './service';

export default function IntakeAdvice({
  patient,
  company,
  onUse,
  onBooking,
  onCourse,
  disabled,
}: {
  patient: string;
  company: string;
  disabled: boolean;
  onUse: (previous: NonNullable<S.Guidance['recent']>) => void;
  onBooking?: S.BookingLink;
  onCourse?: (key: string) => void;
}) {
  const [data, setData] = useState<S.Guidance>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    S.advice(patient, company)
      .then((r) => {
        if (!current) return;
        if (r.patient !== patient || r.company !== company) setFailed(true);
        else setData(r);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [patient, company, attempt]);
  if (failed)
    return (
      <Alert
        showIcon
        type="warning"
        title="暂时无法核对既往就诊，请人工确认就诊目的。"
        action={<Button onClick={() => retry(attempt + 1)}>重试</Button>}
      />
    );
  if (!data || data.patient !== patient || data.company !== company)
    return (
      <Typography.Text type="secondary">
        正在核对本机构就诊资料…
      </Typography.Text>
    );
  const { recent, episode, booking } = data;
  const times = booking?.times;
  const pending = booking?.pending;
  const hasBooking = !!(times?.length || pending?.total);
  return (
    <Alert
      type={hasBooking ? 'warning' : 'info'}
      showIcon
      title={
        hasBooking
          ? '核对来院目的 · 仅按原医嘱治疗时可直接办理预约业务'
          : recent?.key
            ? '本机构有既往门诊，请核对是否复诊'
            : recent
              ? '未查到本机构已完成的门诊，请核对初复诊'
              : '既往门诊信息不可用，请人工核对'
      }
      description={
        <Space orientation="vertical" size={4} style={{ width: '100%' }}>
          {booking && (
            <Space wrap size={6}>
              {!!times?.length && (
                <Tag color="orange">
                  今日治疗 {times.slice(0, 3).join('、')}
                  {times.length > 3 ? ' 等' : ''}
                </Tag>
              )}
              {!!pending?.total && (
                <Tag color="blue">待预约医嘱 {pending.total} 条</Tag>
              )}
              {(times === null || pending === null) && (
                <span>部分治疗信息不可用，请在预约页核实。</span>
              )}
              {onBooking && (
                <Button
                  size="small"
                  disabled={disabled}
                  onClick={() => onBooking({ patient, company })}
                >
                  查看治疗预约
                </Button>
              )}
              {onBooking && !!pending?.total && (
                <Button
                  size="small"
                  disabled={disabled}
                  onClick={() =>
                    onBooking({ patient, company, workbench: true })
                  }
                >
                  办理治疗预约
                </Button>
              )}
            </Space>
          )}
          {recent?.key && (
            <Space wrap size={6}>
              <span>
                上次就诊 {recent.date} · {recent.department} ·{' '}
                {recent.name || '医生信息不可见'}
              </span>
              <Button
                size="small"
                disabled={disabled}
                onClick={() => onUse(recent)}
              >
                {recent.doctor ? '复诊并选用原医生' : '设为复诊'}
              </Button>
            </Space>
          )}
          {episode && (
            <Space wrap size={6}>
              <Tag color="cyan">进行中疗程</Tag>
              {episode.title || episode.name}
              {onCourse && (
                <Button
                  disabled={disabled}
                  size="small"
                  onClick={() => onCourse(episode.key)}
                >
                  查看原就诊
                </Button>
              )}
            </Space>
          )}
          {!booking && !recent?.key && !episode && (
            <span>仅展示授权范围内的记录。继续治疗前请核对原医嘱和预约。</span>
          )}
        </Space>
      }
    />
  );
}
