import { ProFormTextArea } from '@ant-design/pro-components';
import { Alert, Col, Tag, Tooltip } from 'antd';
import dayjs from 'dayjs';
import ui from './OrderBatch.module.css';
import * as S from './service';

export const modeName = (mode: S.ContinuationMode) =>
  mode === 'renew' ? '续开' : '调整';
export type Prepared = S.Preparation & {
  duration: S.OrderDuration;
  item: S.OrderItem;
};
export async function prepare(
  context: S.Context,
  row: S.OrderRow,
  mode: S.ContinuationMode,
): Promise<Prepared> {
  const { key, patient } = context.context;
  const prepared = await S.prepareContinuation(context.context, row, mode);
  const old = prepared.baseline;
  if (
    !old ||
    prepared.key !== key ||
    prepared.patient !== patient ||
    old.name !== row.name ||
    old.modified !== row.modified ||
    mode !== prepared.mode
  )
    throw new Error('医嘱与当前患者或就诊不匹配');
  const catalog = await S.picker(key, old.care_setting);
  const choice = catalog.projects.find((p) => p.value === old.therapy_type);
  if (!choice?.duration_defaults)
    throw new Error(
      '原治疗项目不可开立，或缺少项目时长，请刷新并核对项目配置。',
    );
  return {
    ...prepared,
    duration: choice.duration_defaults,
    item: {
      kind: 'Treatment',
      order_term: 'Long Term',
      order_item: old.order_item,
      therapy_type: old.therapy_type,
      care_setting: old.care_setting,
      sessions: old.sessions,
      notes: '',
      start_date: old.earliest || undefined,
      continuation: {
        mode,
        source: old.name,
        modified: old.modified,
        reason: '',
      },
    },
  };
}

const hints: Record<string, string> = {
  退回待处理: '查看医嘱记录，按退回意见补充后重新核对。',

  待本人复核: '打开复核，核对原申请后确认或退回。',
  有效期待核对: '打开详情，核对原医嘱有效期与来源。',
};
export function Attention({ row }: { row: S.OrderRow }) {
  return (
    <>
      {row.attention
        ?.filter(
          (text) =>
            text !== '治疗中断' &&
            text !== '治疗待提交' &&
            text !== '已登记停嘱',
        )
        .map((text) => (
          <Tooltip
            key={text}
            title={
              hints[text] || '核对治疗进度及后续医嘱，如需继续请另行开立。'
            }
          >
            <Tag
              color={
                ['已过期', '治疗中断', '退回待处理'].includes(text)
                  ? 'red'
                  : 'orange'
              }
            >
              {text}
            </Tag>
          </Tooltip>
        ))}
    </>
  );
}

export function ChangeInfo({
  value,
  baseline,
}: {
  value: S.Continuation;
  baseline?: S.Baseline;
}) {
  return (
    <div className={ui.meta}>
      <strong>
        {modeName(value.mode)}自 {value.source}
      </strong>
      {baseline && (
        <small>
          原有效期 {baseline.start_date} 至 {baseline.end_date} ·{' '}
          {baseline.sessions} 次 · {baseline.frequency}
        </small>
      )}
      {baseline?.stop_at && (
        <span className={ui.caution}>原医嘱停止生效 {baseline.stop_at}</span>
      )}
      <span>临床依据 · {value.reason}</span>
    </div>
  );
}
export function changeStart(
  source?: S.OrderRow,
  ref?: S.Continuation,
  ready?: Prepared,
) {
  if (ready?.baseline.earliest) return ready.baseline.earliest;
  if (!source || !ref) return;
  const boundary =
    ref.mode === 'renew' ? source.order_items?.[0]?.end_date : source.stop_at;
  return boundary
    ? dayjs(boundary).add(1, 'day').format('YYYY-MM-DD')
    : undefined;
}
export function ChangeForm({
  value,
  baseline,
  source,
  first,
}: {
  value: S.Continuation;
  baseline?: S.Baseline;
  source?: S.OrderRow;
  first?: string;
}) {
  const previous = baseline || source?.order_items?.[0];
  const stop = baseline?.stop_at || source?.stop_at;
  const adjusting = value.mode === 'adjust';
  return (
    <>
      <Col span={24}>
        <Alert
          showIcon
          type={adjusting ? 'warning' : 'info'}
          title={`${modeName(value.mode)}长期医嘱 · ${value.source}`}
          description={
            <div className={ui.meta}>
              {previous && (
                <span>
                  原有效期 {previous.start_date} 至 {previous.end_date} ·{' '}
                  {previous.sessions} 次 {baseline?.frequency}
                </span>
              )}
              {adjusting && !stop ? (
                <strong>
                  尚未核实原医嘱停止时间。可先保存草稿，单独登记停止后再提交。
                </strong>
              ) : (
                <strong>
                  {stop && `停止生效 ${stop} · `}
                  {first && `新医嘱最早 ${first} 生效`}
                </strong>
              )}
              <span>
                新医嘱独立办理，原预约和执行记录保留。请重新核对频次、临床目的和风险。
              </span>
            </div>
          }
        />
      </Col>
      <ProFormTextArea
        name="change_reason"
        colProps={{ span: 24 }}
        label={modeName(value.mode) + '依据'}
        rules={[
          {
            required: true,
            whitespace: true,
            max: 2000,
            message: '请填写本次临床依据，最多 2000 字',
          },
        ]}
        fieldProps={{
          maxLength: 2000,
          showCount: true,
          autoSize: { minRows: 2, maxRows: 5 },
        }}
        placeholder={
          adjusting
            ? '填写调整原因及频次、疗程等变化'
            : '填写继续治疗的临床依据'
        }
      />
    </>
  );
}
