import { Alert, App, Button, Input, Modal, Space, Tag } from 'antd';
import { useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import type { Workspace } from './service';
import ui from './touch.module.css';

export type SelfState = {
  status:
    | 'new'
    | 'invite'
    | 'draft'
    | 'return'
    | 'submitted'
    | 'cancel'
    | 'adopt';
  unavailable?: boolean;
  at?: string;
  reason?: string;
  submitted_at?: string;
  version: string;
  answers?: { title: string; label: string }[];
};
export const activeSelf = (s?: SelfState) =>
  !!s && ['invite', 'draft', 'return', 'submitted'].includes(s.status);
export const selfLabels = {
  new: '可发起自评',
  invite: '待患者填写',
  draft: '患者填写中',
  return: '已退回患者',
  submitted: '自评待核对',
  adopt: '已采纳自评',
  cancel: '已撤回',
};
const actions = {
  invite: '发起自评',
  adopt: '采纳为评分草稿',
  return: '退回重填',
  cancel: '撤回自评',
};
type Action = keyof typeof actions;

export function SelfReview({
  data,
  disabled,
  sync,
}: {
  data: Workspace;
  disabled: boolean;
  sync: () => void;
}) {
  const { message } = App.useApp();
  const [open, show] = useState(false);
  const [busy, lock] = useState(false);
  const [error, fail] = useState('');
  const [reason, write] = useState('');
  const [action, choose] = useState<Action>();
  const state = data.self_report;
  if (!state) return null;
  const { status, version } = state;
  const canInvite = status === 'new' || status === 'cancel';
  const required = action === 'return' || action === 'cancel';
  const commit = async () => {
    if (busy || !action) return;
    lock(true);
    fail('');
    try {
      await post<SelfState>('assessment_self', 'handle', {
        name: data.task.name,
        version,
        action,
        confirmed: true,
        request_id: crypto.randomUUID(),
        reason: reason.trim(),
      });
      message.success(
        action === 'invite'
          ? '已发至患者本人门户'
          : action === 'adopt'
            ? '已采纳为评分草稿，请核对并补全评估结论'
            : actions[action] + '成功',
      );
      show(false);
      sync();
    } catch (e) {
      const detail = errorMessage(
        e,
        '请核对患者本人门户授权及当前任务的办理权限。',
      );
      fail(
        detail === '操作失败，请核对资料或重新加载。'
          ? action === 'invite'
            ? '未能发起。请先核对患者是否已开通本机构本人门户并同意授权，以及量表版本、任务状态和截止日期。'
            : '未能确认办理结果，请刷新状态后核对患者授权和当前任务。'
          : detail,
      );
    } finally {
      lock(false);
    }
  };
  return (
    <>
      <Button
        type={status === 'submitted' ? 'primary' : 'default'}
        disabled={disabled}
        title={disabled ? '请先保存当前修改并核对任务状态' : undefined}
        onClick={() => {
          choose(canInvite ? 'invite' : undefined);
          show(true);
          fail('');
          write('');
        }}
      >
        {canInvite ? '发起患者自评' : selfLabels[status]}
      </Button>
      {open && (
        <Modal
          open
          title="患者自评核对"
          width={680}
          onCancel={() => show(false)}
          mask={{ closable: false }}
          closable={!busy}
          keyboard={!busy}
          footer={
            <Space wrap>
              <Button disabled={busy} onClick={() => show(false)}>
                关闭
              </Button>
              {activeSelf(state) && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    show(false);
                    sync();
                  }}
                >
                  刷新状态
                </Button>
              )}
              {action ? (
                <>
                  <Button
                    disabled={busy || (required && !reason.trim())}
                    type="primary"
                    loading={busy}
                    onClick={commit}
                  >
                    确认{actions[action]}
                  </Button>
                  {!canInvite && (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        choose(undefined);
                        fail('');
                        write('');
                      }}
                    >
                      上一步
                    </Button>
                  )}
                </>
              ) : (
                <>
                  {activeSelf(state) && (
                    <Button onClick={() => choose('cancel')}>撤回自评</Button>
                  )}
                  {status === 'submitted' && !state.unavailable && (
                    <>
                      <Button onClick={() => choose('return')}>退回重填</Button>
                      <Button type="primary" onClick={() => choose('adopt')}>
                        核对采纳
                      </Button>
                    </>
                  )}
                </>
              )}
            </Space>
          }
        >
          <div className={ui.review}>
            <b>
              {data.identity.patient_name} · {data.identity.name}　
              {data.task.assessment_template}
            </b>
            <p>
              <Tag color="cyan">{selfLabels[status]}</Tag>
              {state.at?.slice(0, 16)}　截止 {data.task.due_date}
            </p>
            {canInvite && (
              <Alert
                showIcon
                type="info"
                title="请核对患者本人、量表适用范围和截止日期"
                description="邀请将发送至本机构已授权的本人门户「我的自评」。邀请期间暂停专业评分，已提交的回答须由您核对。"
              />
            )}
            {state.unavailable && (
              <Alert
                showIcon
                type="warning"
                title="本次作答暂不可核对"
                description="请核对患者门户授权、任务截止日期、异常及量表版本。条件恢复后可刷新，或撤回自评改由医护人员填写。"
              />
            )}
            {state.answers && (
              <>
                <p>
                  患者提交于 {state.submitted_at?.slice(0, 19)} ·
                  以下保留患者原始回答
                </p>
                <ol>
                  {state.answers.map((r, i) => (
                    <li key={r.title + String(i)}>
                      <div>{r.title}</div>
                      <strong>{r.label}</strong>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {activeSelf(state) && status !== 'submitted' && (
              <p>等待患者本人提交。未提交的草稿仅供患者本人查看。</p>
            )}
            {state.reason && <p>上次办理说明　{state.reason}</p>}
            {action === 'adopt' && (
              <Alert
                showIcon
                type="warning"
                title="已逐项核对患者作答，确认将其带入评分草稿？"
                description="采纳后仍需核对实际评估时间、评分与结论，手动提交后才会归档。"
              />
            )}
            {required && (
              <>
                <p>
                  {action === 'return'
                    ? '说明将显示给患者本人，请写明需要复核的题目。'
                    : '撤回后患者不能继续作答，您可使用专业评分。'}
                </p>
                <Input.TextArea
                  aria-label="办理说明"
                  placeholder="填写办理说明（必填）"
                  value={reason}
                  disabled={busy}
                  rows={3}
                  showCount
                  maxLength={500}
                  onChange={(e) => write(e.target.value)}
                />
              </>
            )}
            {error && <Alert type="error" showIcon title={error} />}
          </div>
        </Modal>
      )}
    </>
  );
}
