import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  Popconfirm,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { popProps } from '../DoctorWorkstation/ClinicalSurface';
import ui from '../DoctorWorkstation/ClinicalSurface.module.css';
import styles from './closure.module.css';
import * as S from './service';

type Props = {
  onContinue?: () => void;
  scope: S.Context;
  value: S.Workspace;
  disabled: boolean;
  dirty: () => void;
  go: (tab: 'compare' | 'summary' | 'handoff') => void;
  refresh: () => void;
  close: (check: S.Check, reason: string) => Promise<boolean | undefined>;
};
const hints: Record<string, string> = {
  pending: '在疗程与目标中复核历史来源',
  stale: '在疗程与目标中核对关联记录',
  hold: '请在康复医嘱中核对暂停记录',
  therapy: '请联系责任治疗师核对执行进度',
  nursing: '请与护理人员核对任务状态',
  records: '请核对治疗任务与治疗记录',
  order: '请返回康复医嘱核对执行与停嘱状态',
  assessment: '请在评估工作站核对待完成的任务',
};
export default function ClosureCheck(props: Props) {
  const { value, scope, go } = props;
  if (value.episode.status === 'Closed')
    return (
      <Alert
        showIcon
        type="success"
        title="本疗程已结案"
        description={
          <Space orientation="vertical" size={8}>
            <div>
              {scope.encounter.startsWith('ip:')
                ? '确认出院后可办理出院随访。'
                : '门诊随访计划由本次接诊医师另行确认。'}
            </div>
            <div>
              {value.can_continue && props.onContinue
                ? '如需继续康复，可关联本疗程重新制定目标与计划。'
                : '复诊时，可在新就诊的「疗程与治疗计划」中选择「延续已结案疗程」。'}
            </div>
            <Space wrap>
              <Button disabled={props.disabled} onClick={() => go('summary')}>
                查看小结
              </Button>
              <Button
                type="primary"
                disabled={props.disabled}
                onClick={() => go('handoff')}
              >
                {scope.encounter.startsWith('ip:')
                  ? '随访交接'
                  : '门诊随访计划'}
              </Button>
              {value.can_continue && props.onContinue && (
                <Button disabled={props.disabled} onClick={props.onContinue}>
                  建立下一疗程
                </Button>
              )}
            </Space>
          </Space>
        }
      />
    );
  if (!value.can_manage)
    return <Alert type="info" showIcon title="当前账号无结案权限" />;
  return <Inspection {...props} />;
}

function Inspection({
  scope,
  value,
  go,
  disabled,
  dirty,
  close,
  refresh,
}: Props) {
  const { patient, encounter, episode } = scope;
  const [tick, recheck] = useState(0);
  const [result, setResult] = useState<S.Check>();
  const [failure, setFailure] = useState('');
  const [reason, setReason] = useState('');
  const [verified, verify] = useState(false);
  const version = value.episode.modified;
  useEffect(() => {
    let active = true;
    setResult(undefined);
    setFailure('');
    verify(false);
    S.preview({ patient, encounter, episode })
      .then((c) => {
        if (!active) return;
        if (
          c?.patient !== patient ||
          c.encounter !== encounter ||
          c.episode !== episode ||
          !c.stamp ||
          !c.modified ||
          !c.checked_at ||
          !Array.isArray(c.issues) ||
          typeof c.required !== 'boolean' ||
          c.ready !== (c.issues.length === 0) ||
          ![c.orders, c.finals, c.summaries].every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          ) ||
          (c.ready && c.required && (!c.finals || !c.summaries))
        )
          throw new Error('请重新核对结案资料。');
        setResult(c);
      })
      .catch((e) => {
        if (active) setFailure(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [episode, encounter, patient, tick, version]);
  function retry() {
    verify(false);
    setResult(undefined);
    recheck((v) => v + 1);
  }
  const stale = result && result.modified !== version;
  const ready = !disabled && !stale && result?.ready === true;
  const allowed = ready && verified && !!reason.trim();
  return (
    <>
      <ProCard
        className={styles.card}
        variant="outlined"
        size="small"
        title="结案预检"
        extra={
          <Button
            size="small"
            icon={<ReloadOutlined aria-hidden />}
            disabled={disabled || (!result && !failure)}
            onClick={retry}
          >
            重新核对
          </Button>
        }
      >
        <div className={styles.header}>
          <strong>
            {value.episode.title} · {episode}
          </strong>
          {result && <span>核对时间 {result.checked_at.slice(0, 19)}</span>}
        </div>
        {failure ? (
          <Alert
            type="error"
            showIcon
            title="暂时无法核对结案条件"
            description={failure}
          />
        ) : !result ? (
          <Spin />
        ) : stale ? (
          <Alert
            type="warning"
            showIcon
            title="疗程版本已变化，请刷新疗程后重新核对。"
            action={<Button onClick={refresh}>刷新疗程</Button>}
          />
        ) : (
          <>
            <div className={ui.facts}>
              <div>
                <span>关联医嘱</span>
                <strong>{result.orders} 条</strong>
              </div>
              <div data-ready={!!result.finals}>
                <span>有效终评</span>
                <strong>{result.finals} 份</strong>
              </div>
              <div data-ready={!!result.summaries}>
                <span>已归档小结</span>
                <strong>{result.summaries} 份</strong>
              </div>
            </div>
            <div className={styles.header}>
              <Tag
                color={result.ready ? 'success' : 'warning'}
                icon={
                  result.ready ? (
                    <CheckCircleOutlined />
                  ) : (
                    <ExclamationCircleOutlined />
                  )
                }
              >
                {result.ready ? '预检通过' : `${result.issues.length} 项待处理`}
              </Tag>
              <Space wrap size={4}>
                <Button type="link" size="small" onClick={() => go('compare')}>
                  核对评估
                </Button>
                <Button type="link" size="small" onClick={() => go('summary')}>
                  疗程小结
                </Button>
              </Space>
            </div>
            {result.issues.map((issue) => (
              <div key={issue.code} className={styles.issue}>
                <strong>{issue.message}</strong>
                {hints[issue.code] && <div>{hints[issue.code]}</div>}
              </div>
            ))}
            <div className={styles.hint}>
              {result.required
                ? '已有完成治疗，结案须有有效终评和已归档小结。'
                : '未检出关联的已完成治疗，请确认疗程资料齐全。'}{' '}
              预检不会修改任务、医嘱或预约。
            </div>
          </>
        )}
      </ProCard>
      <Form.Item label="结案原因" required>
        <Input.TextArea
          aria-label="结案原因"
          rows={3}
          maxLength={2000}
          showCount
          placeholder="记录本次结案的原因和后续安排"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            verify(false);
            dirty();
          }}
        />
      </Form.Item>
      <Space wrap className={ui.actions}>
        <Checkbox
          checked={verified}
          disabled={!ready || !reason.trim()}
          onChange={(e) => verify(e.target.checked)}
        >
          已核对患者、疗程、关联任务及结案材料
        </Checkbox>
        <Popconfirm
          {...popProps}
          disabled={!allowed}
          title="确认结束本次康复疗程？"
          description={`${value.episode.title} · ${episode} · 结案后不能再向本疗程添加评估和治疗记录。`}
          okText="确认结案"
          onConfirm={async () => {
            if (allowed && result && !(await close(result, reason.trim())))
              retry();
          }}
        >
          <Button type="primary" disabled={!allowed}>
            确认结案
          </Button>
        </Popconfirm>
      </Space>
    </>
  );
}
