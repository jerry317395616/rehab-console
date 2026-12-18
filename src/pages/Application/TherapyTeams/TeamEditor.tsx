import { UsergroupAddOutlined } from '@ant-design/icons';
import {
  ProCard,
  ProForm,
  ProFormText,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Drawer,
  Form,
  Input,
  Select,
  Space,
  Steps,
  Switch,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import Handoff from './Handoff';
import MemberEditor from './MemberEditor';
import {
  active,
  api,
  type Directory,
  type Editor,
  errorMessage,
  type Links,
  type Member,
  type Options,
  payload,
  period,
  personName,
  preview,
  type Review,
  roles,
  saveTeam,
  type Team,
} from './service';
import s from './Team.module.css';

const titles = {
  new: '新增治疗组',
  edit: '编辑治疗组',
  members: '调整成员',
  exit: '办理退组',
  move: '成员转组',
  leader: '更换组长',
  state: '调整启用状态',
};
const key = (m: Member) => m.name || m.therapist + '-' + m.valid_from;
export default function TeamEditor({
  editor,
  opts,
  links,
  close,
  saved,
}: {
  editor: Editor;
  opts: Options;
  links: Links;
  close: () => void;
  saved: (id: string) => void;
}) {
  const { message, modal } = App.useApp();
  const { action, member } = editor;
  const today = opts.site_today;
  const moving = action === 'move',
    leaving = moving || action === 'exit';
  const [draft, set] = useState<Team>(() =>
    editor.team
      ? {
          ...editor.team,
          enabled:
            action === 'state'
              ? Number(!editor.team.enabled)
              : Number(editor.team.enabled),
        }
      : {
          team_name: '',
          company: opts.companies.length === 1 ? opts.companies[0].value : '',
          department:
            opts.departments.length === 1 ? opts.departments[0].value : '',
          enabled: 1,
          members: [],
        },
  );
  const [stage, step] = useState(
    action === 'members' ? 1 : action === 'leader' || leaving ? 2 : 0,
  );
  const [showMembers, pick] = useState(false),
    [reason, note] = useState(''),
    [error, fail] = useState(''),
    [review, show] = useState<Review>();
  const [targets, choices] = useState<Team[]>([]),
    [dest, select] = useState<Team>(),
    [targetMentor, teach] = useState<string>();
  const [targetSearch, search] = useState(''),
    [targetId, selectId] = useState<string>();
  const [busy, wait] = useState(false),
    lock = useRef(false),
    dirty = useRef(action === 'state');
  const members = draft.members;
  const formal = draft.formal_users || [];
  const leaders = members
    .filter(
      (r) =>
        active(r, today) &&
        formal.includes(r.therapist) &&
        (!leaving || r.therapist !== member?.therapist),
    )
    .map((r) => ({ value: r.therapist, label: personName(r) }));
  const leavingRow = member && members.find((r) => r.name === member.name);
  const joinDay = leavingRow?.valid_to
    ? dayjs(leavingRow.valid_to).add(1, 'day').format('YYYY-MM-DD')
    : '';
  const mentors = (rows: Member[], r: Member, from: string) =>
    rows
      .filter(
        (t) =>
          t.member_role === 'Mentor' &&
          active(t, from) &&
          t.therapist !== r.therapist,
      )
      .map((t) => ({ value: t.therapist, label: personName(t) }));
  function patch(values: Partial<Team>) {
    dirty.current = true;
    set({ ...draft, ...values });
    fail('');
  }
  function update(row: Member, v: Partial<Member>) {
    patch({
      members: members.map((m) => (key(m) === key(row) ? { ...m, ...v } : m)),
    });
  }
  function dismiss() {
    if (lock.current) return;
    if (!dirty.current) return close();
    modal.confirm({
      title: '放弃尚未保存的治疗组资料？',
      okText: '放弃',
      cancelText: '继续编辑',
      onOk: close,
    });
  }
  useEffect(() => {
    if (!moving) return;
    let valid = true;
    const timer = setTimeout(
      () =>
        api<Directory>('get_teams', {
          company: draft.company,
          department: draft.department,
          enabled: '1',
          keyword: targetSearch,
          page_size: 100,
        })
          .then((v) => {
            if (valid)
              choices(
                v.data.filter((t) => t.name !== draft.name && t.can_edit),
              );
          })
          .catch((e) => {
            if (valid) fail(errorMessage(e));
          }),
      180,
    );
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [moving, draft.company, draft.department, draft.name, targetSearch]);
  useEffect(() => {
    if (!targetId) return;
    let valid = true;
    api<Team>('get_team', { name: targetId })
      .then((v) => {
        if (valid) select(v);
      })
      .catch((e) => {
        if (valid) fail(errorMessage(e));
      });
    return () => {
      valid = false;
    };
  }, [targetId]);
  const fields = payload(draft, reason.trim());
  const request = {
    ...fields,
    move: moving
      ? {
          name: dest?.name,
          modified: dest?.modified,
          row: member?.name,
          mentor: targetMentor,
        }
      : undefined,
  };
  async function next() {
    if (lock.current) return;
    fail('');
    if (stage === 0) {
      if (!draft.team_name.trim() || !draft.company || !draft.department)
        return fail('请填写治疗组名称并选择机构和科室。');
      if (action !== 'state') {
        step(1);
        return;
      }
    }
    if (stage === 1) {
      if (!members.length) return fail('请至少添加一名成员。');
      step(2);
      return;
    }
    if (stage === 2 || action === 'state') {
      if (leaving && draft.team_lead === member?.therapist)
        return fail('请先指定接任组长。');
      if (draft.enabled && !leaders.some((l) => l.value === draft.team_lead))
        return fail('请选择当前在组的正式治疗师担任组长。');
      if (leaving && (!leavingRow?.valid_to || leavingRow.valid_to < today))
        return fail('请选择最后在组日期（包含当天）。');
      if (moving && (!dest || dest.name !== targetId))
        return fail('请先选择目标组并等待成员加载完成。');
      if (!reason.trim()) return fail('请填写本次变更说明。');
    }
    wait(true);
    lock.current = true;
    try {
      if (review) {
        const value = await saveTeam({ ...request, review: review.review });
        message.success(moving ? '已保存转组安排' : '治疗组已保存');
        saved(value.name);
      } else show(await preview(request));
    } catch (e) {
      fail(errorMessage(e));
      show(undefined);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const selected = member
    ? members.filter((m) => m.name === member.name)
    : members.filter((m) => !m.ended);
  const from = (r: Member) =>
    dayjs(r.valid_from).isAfter(today, 'day') ? r.valid_from : today;
  const roster = (
    <ProTable<Member>
      rowKey={key}
      size="small"
      search={false}
      options={false}
      toolBarRender={false}
      cardProps={false}
      pagination={false}
      scroll={{ x: stage === 1 ? 560 : 687, y: 315 }}
      dataSource={selected}
      locale={{ emptyText: '尚未选择成员，请点击「批量添加成员」。' }}
      columns={[
        {
          title: '治疗师',
          width: 140,
          render: (_, r) => (
            <>
              <strong>{personName(r)}</strong>
              <span className={s.sub}>
                {formal.includes(r.therapist) ? '正式治疗师' : '需核对带教'}
              </span>
            </>
          ),
        },
        {
          title: '入组日期',
          width: 138,
          render: (_, r) =>
            r.name || stage === 2 ? (
              r.valid_from
            ) : (
              <DatePicker
                allowClear={false}
                size="small"
                value={dayjs(r.valid_from)}
                disabledDate={(d) => d.format('YYYY-MM-DD') < today}
                onChange={(d) =>
                  update(r, {
                    valid_from: d?.format('YYYY-MM-DD') || r.valid_from,
                  })
                }
              />
            ),
        },
        {
          title: leaving ? '最后在组日（含）' : '结束日期（含）',
          width: 148,
          render: (_, r) => (
            <DatePicker
              size="small"
              aria-label={personName(r) + '结束日期'}
              placeholder={leaving ? '请选择' : '长期'}
              value={r.valid_to ? dayjs(r.valid_to) : null}
              disabledDate={(d) =>
                d.format('YYYY-MM-DD') < from(r) ||
                !!(
                  leaving &&
                  member?.valid_to &&
                  d.format('YYYY-MM-DD') > member.valid_to
                )
              }
              onChange={(d) => {
                teach(undefined);
                update(r, { valid_to: d?.format('YYYY-MM-DD') });
              }}
            />
          ),
        },
        ...(stage === 1
          ? [
              {
                title: '操作',
                width: 100,
                render: (_: unknown, r: Member) =>
                  r.name ? (
                    '保留历史'
                  ) : (
                    <Button
                      size="small"
                      type="link"
                      onClick={() =>
                        patch({ members: members.filter((m) => m !== r) })
                      }
                    >
                      移除
                    </Button>
                  ),
              },
            ]
          : [
              {
                title: '组内职责',
                width: 114,
                render: (_: unknown, r: Member) =>
                  leaving ? (
                    roles[r.member_role]
                  ) : (
                    <Select
                      size="small"
                      style={{ width: '100%' }}
                      aria-label={personName(r) + '职责'}
                      value={r.member_role}
                      options={Object.entries(roles).map(([value, label]) => ({
                        value,
                        label,
                        disabled:
                          value === 'Mentor' && !formal.includes(r.therapist),
                      }))}
                      onChange={(member_role) => update(r, { member_role })}
                    />
                  ),
              },
              {
                title: '带教老师',
                width: 140,
                render: (_: unknown, r: Member) =>
                  formal.includes(r.therapist) ? (
                    '—'
                  ) : leaving ? (
                    r.mentor_label || '未设置'
                  ) : (
                    <Select
                      size="small"
                      style={{ width: '100%' }}
                      placeholder="请选择"
                      allowClear
                      aria-label={personName(r) + '带教'}
                      options={mentors(members, r, from(r))}
                      value={r.mentor}
                      onChange={(mentor) => update(r, { mentor })}
                    />
                  ),
              },
            ]),
      ]}
    />
  );
  const config = stage === 0 && !review;
  const first =
    action === 'state' ||
    stage === 0 ||
    (stage === 1 && action === 'members') ||
    (stage === 2 && (action === 'leader' || leaving));
  return (
    <Drawer
      open
      size="min(894px,100vw)"
      title={titles[action]}
      onClose={dismiss}
      closable={!busy}
      mask={{ closable: false }}
      styles={{ body: { padding: 18, background: '#f5f8fa' } }}
      footer={
        <div className={s.line}>
          <Button onClick={dismiss} disabled={busy}>
            取消
          </Button>
          <Space>
            {(!first || review) && (
              <Button
                disabled={busy}
                onClick={() => {
                  fail('');
                  if (review) show(undefined);
                  else step(stage - 1);
                }}
              >
                {review ? '返回修改' : '上一步'}
              </Button>
            )}
            <Button
              type="primary"
              disabled={!!review?.blockers.length}
              loading={busy}
              onClick={next}
            >
              {review
                ? '确认保存'
                : stage < 2 && action !== 'state'
                  ? '下一步'
                  : '预览变更'}
            </Button>
          </Space>
        </div>
      }
    >
      <div className={s.stack}>
        {['new', 'edit'].includes(action) && (
          <Steps
            size="small"
            responsive={false}
            current={stage}
            items={[
              { title: '基本信息' },
              { title: '选择成员' },
              { title: '设置职责' },
            ]}
          />
        )}
        {error && <Alert showIcon type="error" title={error} />}
        {!config && (
          <div className={s.summary}>
            <strong>
              {draft.team_name}　{draft.enabled ? '启用' : '停用'}
            </strong>
            <span>
              {draft.company} · {draft.department}
            </span>
            <span>
              组长{' '}
              {leaders.find((l) => l.value === draft.team_lead)?.label ||
                '未指定'}
            </span>
          </div>
        )}
        {review ? (
          <>
            <ProCard title="变更核对" size="small">
              <div className={s.stack}>
                <span>{reason}</span>
                {moving && (
                  <strong>
                    {leavingRow?.person} 将于 {joinDay} 转入 {dest?.team_name}
                  </strong>
                )}
                {action !== 'state' && (
                  <div className={s.review}>
                    {selected.map((m) => (
                      <div key={key(m)} className={s.line}>
                        <strong>{personName(m)}</strong>
                        <span>{period(m)}</span>
                        <span>
                          {roles[m.member_role]}{' '}
                          {m.mentor
                            ? '· 带教 ' +
                              members.find((t) => t.therapist === m.mentor)
                                ?.person
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <Handoff
                  review={review}
                  links={links}
                  team={draft.name}
                  day={leavingRow?.valid_to || today}
                />
              </div>
            </ProCard>
          </>
        ) : (
          <>
            {config && (
              <ProCard title="治疗组归属与负责人" size="small">
                <ProForm
                  submitter={false}
                  onFinish={async () => {
                    await next();
                  }}
                  initialValues={draft}
                  onValuesChange={(values) => patch(values)}
                >
                  <ProFormText
                    name="team_name"
                    label="治疗组名称"
                    rules={[{ required: true }]}
                    fieldProps={{ 'aria-label': '治疗组名称', maxLength: 140 }}
                    placeholder="例如 运动治疗组"
                    disabled={action === 'state'}
                  />
                  <div className={s.two}>
                    {(['company', 'department'] as const).map((field, i) => (
                      <Form.Item
                        key={field}
                        required
                        label={i ? '医疗科室' : '机构'}
                      >
                        <Select
                          aria-label={i ? '医疗科室' : '机构'}
                          disabled={!!draft.name || !!members.length}
                          showSearch={{ optionFilterProp: 'label' }}
                          value={draft[field] || undefined}
                          options={i ? opts.departments : opts.companies}
                          onChange={(value) => patch({ [field]: value })}
                        />
                      </Form.Item>
                    ))}
                  </div>
                  <Form.Item label="启用状态">
                    <Space>
                      <Switch
                        disabled={action === 'state'}
                        checked={!!draft.enabled}
                        onChange={(v) => patch({ enabled: Number(v) })}
                      />
                      {draft.enabled ? '启用' : '停用'}
                      <span className={s.dim}>
                        启用的组须有在组的正式治疗师担任组长。
                      </span>
                    </Space>
                  </Form.Item>
                  {action !== 'state' && (
                    <Form.Item label="备注">
                      <Input.TextArea
                        value={draft.notes || ''}
                        onChange={(e) => patch({ notes: e.target.value })}
                        rows={2}
                        maxLength={1000}
                      />
                    </Form.Item>
                  )}
                </ProForm>
              </ProCard>
            )}
            {stage === 1 && (
              <ProCard
                size="small"
                title={'成员清单 · ' + selected.length + ' 人'}
                extra={
                  !member && (
                    <Button
                      type="primary"
                      icon={<UsergroupAddOutlined />}
                      onClick={() => pick(true)}
                    >
                      批量添加成员
                    </Button>
                  )
                }
              >
                {roster}
                <p className={s.dim}>
                  入组和结束日期均含当天。退组请填写结束日期，已结束的成员记录保留在历史成员中。
                </p>
              </ProCard>
            )}
            {stage === 2 && (
              <ProCard
                size="small"
                title={leaving ? '成员去向与交接' : '组长与组内职责'}
              >
                <div className={s.stack}>
                  <div>
                    组长　
                    <Select
                      aria-label="组长"
                      style={{ minWidth: 210 }}
                      value={
                        leaders.find((l) => l.value === draft.team_lead)?.value
                      }
                      allowClear={!draft.enabled}
                      placeholder="选择在组正式治疗师"
                      options={leaders}
                      onChange={(team_lead) => patch({ team_lead })}
                    />
                  </div>
                  {member?.therapist === draft.team_lead && leaving && (
                    <Alert
                      type="warning"
                      showIcon
                      title="组长退组前请先指定接任组长。"
                    />
                  )}
                  {action !== 'leader' && roster}
                  {moving && (
                    <>
                      <span>
                        目标组 ·{' '}
                        {joinDay
                          ? joinDay + ' 入组，默认担任组员'
                          : '请先填写原组的最后在组日期'}
                      </span>
                      <Select
                        aria-label="目标治疗组"
                        showSearch={{ filterOption: false, onSearch: search }}
                        value={targetId}
                        placeholder="搜索同科室已启用的治疗组"
                        options={targets.map((t) => ({
                          value: t.name,
                          label: t.team_name,
                        }))}
                        onChange={(v) => {
                          selectId(v);
                          select(undefined);
                          teach(undefined);
                          dirty.current = true;
                        }}
                      />
                      {dest && member && !formal.includes(member.therapist) && (
                        <Select
                          aria-label="目标组带教老师"
                          placeholder="选择目标组带教老师"
                          disabled={!joinDay}
                          allowClear
                          value={targetMentor}
                          options={mentors(dest.members, member, joinDay)}
                          onChange={teach}
                        />
                      )}
                    </>
                  )}
                </div>
              </ProCard>
            )}
            {(stage === 2 || action === 'state') && (
              <ProCard size="small" title="变更说明（必填）">
                <Input.TextArea
                  aria-label="变更说明"
                  placeholder="填写本次变更原因"
                  maxLength={1000}
                  rows={2}
                  showCount
                  value={reason}
                  onChange={(e) => {
                    dirty.current = true;
                    note(e.target.value);
                  }}
                />
              </ProCard>
            )}
          </>
        )}
      </div>
      {showMembers && (
        <MemberEditor
          team={draft}
          today={today}
          close={() => pick(false)}
          add={(list, people) => {
            patch({
              members: [...members, ...list],
              formal_users: [...new Set([...formal, ...people])],
            });
            pick(false);
          }}
        />
      )}
    </Drawer>
  );
}
