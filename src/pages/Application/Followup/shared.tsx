import { ProCard, ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { Alert, Button, Checkbox, Form, Spin, Tag } from 'antd';
import { type ReactNode, useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import * as S from './service';
import css from './styles.module.css';

export function Load<T>({
  read,
  children,
}: {
  read: () => Promise<T>;
  children: (value: T) => ReactNode;
}) {
  const [result, set] = useState<T>();
  const [error, fail] = useState('');
  const [retry, reset] = useState(0);
  const [fetcher] = useState(() => read);
  useEffect(() => {
    let live = true;
    fetcher()
      .then((v) => {
        if (live) set(v);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [fetcher, retry]);
  if (error)
    return (
      <Alert
        type="error"
        showIcon
        title={error}
        action={
          <Button
            onClick={() => {
              fail('');
              reset((x) => x + 1);
            }}
          >
            重试
          </Button>
        }
      />
    );
  return result === undefined ? (
    <div className={css.loading}>
      <Spin />
    </div>
  ) : (
    children(result)
  );
}
export function Status({ value }: { value: string }) {
  return (
    <Tag
      color={
        ['Submitted', 'Completed', 'Published', 'Active'].includes(value)
          ? 'cyan'
          : ['Pending', 'Draft'].includes(value)
            ? 'gold'
            : 'default'
      }
    >
      {S.states[value] || value}
    </Tag>
  );
}
export function Identity({
  name,
  patient,
  company,
  source,
  extra,
}: {
  name: string;
  patient: string;
  company: string;
  source?: string;
  extra?: ReactNode;
}) {
  return (
    <div className={css.identity}>
      <div>
        <strong>{name}</strong>　{patient}
        <div>
          {company} {source && ` · 住院 ${source}`}
        </div>
      </div>
      {extra}
    </div>
  );
}
export function Reason({
  title,
  hint,
  confirm,
  onSubmit,
  danger,
  actions,
  children,
}: {
  title: string;
  hint: string;
  confirm?: string;
  onSubmit: (note: string) => Promise<void>;
  danger?: boolean;
  actions: S.Actions;
  children?: ReactNode;
}) {
  return (
    <ProCard size="small" title={title} variant="outlined">
      <ProForm
        submitter={false}
        disabled={actions.busy}
        onValuesChange={actions.dirty}
        onFinish={async (v) => {
          await onSubmit(v.note);
          return false;
        }}
      >
        {children}
        <ProFormTextArea
          name="note"
          label={hint}
          placeholder="请填写实际情况"
          rules={[
            { required: true, whitespace: true, message: `请填写${hint}` },
          ]}
          fieldProps={{ maxLength: 2000, showCount: true, rows: 2 }}
        />
        {confirm && (
          <Form.Item
            name="verify"
            valuePropName="checked"
            rules={[
              {
                validator: (_, v) =>
                  v
                    ? Promise.resolve()
                    : Promise.reject(new Error('请先完成核对')),
              },
            ]}
          >
            <Checkbox>{confirm}</Checkbox>
          </Form.Item>
        )}
        <div className={css.footer}>
          <Button
            type="primary"
            danger={danger}
            htmlType="submit"
            loading={actions.busy}
          >
            {title}
          </Button>
        </div>
      </ProForm>
    </ProCard>
  );
}
export function Schedule({ rules, start }: { rules: S.Rules; start?: string }) {
  const list = new Map<number, string[]>();
  const add = (offset: number, label: string) =>
    list.set(offset, [...(list.get(offset) || []), label]);
  if (rules.mode !== 'Nodes')
    for (let i = 0; i < (rules.repeat_count || 0); i++)
      add(i * (rules.interval_days || 0), `第 ${i + 1} 次随访`);
  for (const node of rules.nodes) add(node.offset_days, node.label);
  return (
    <div className={css.schedule}>
      {[...list]
        .sort(([a], [b]) => a - b)
        .map(([days, labels]) => (
          <div key={days}>
            <strong>
              {start
                ? new Date(Date.parse(start) + days * 86400000)
                    .toISOString()
                    .slice(0, 10)
                : days
                  ? `起始日后 ${days} 天`
                  : '起始日'}
            </strong>
            {labels.join(' / ')}
          </div>
        ))}
    </div>
  );
}
export function Questions({
  questions,
  answers,
}: {
  questions: S.Question[];
  answers?: Record<string, unknown>;
}) {
  return (
    <ol className={css.questions}>
      {questions.map((q) => {
        const value = answers?.[q.key];
        return (
          <li key={q.key}>
            {q.label} {q.required && !answers && <Tag>必答</Tag>}
            <div>
              {answers
                ? value == null || value === ''
                  ? '未填写'
                  : typeof value === 'boolean'
                    ? value
                      ? '是'
                      : '否'
                    : Array.isArray(value)
                      ? value.join('、')
                      : String(value) + (q.scale?.unit || '')
                : q.choices.length
                  ? q.choices.join(' / ')
                  : q.scale
                    ? `${q.scale.minimum}–${q.scale.maximum} ${q.scale.unit} · ${q.scale.lower_label} 至 ${q.scale.upper_label}`
                    : q.kind === 'YesNo'
                      ? '是 / 否'
                      : '文字回答'}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
