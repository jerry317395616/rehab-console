import { SearchOutlined } from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import { Alert, Button, DatePicker, Input, Modal, Space, Tag } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import {
  api,
  type Choice,
  errorMessage,
  type Member,
  type Team,
} from './service';
import s from './Team.module.css';

export default function MemberEditor({
  team,
  today,
  close,
  add,
}: {
  team: Team;
  today: string;
  close: () => void;
  add: (rows: Member[], formal: string[]) => void;
}) {
  const { company, department, members } = team;
  const [query, search] = useState(''),
    [date, pick] = useState(today);
  const [people, set] = useState<Choice[]>([]),
    [selected, choose] = useState<Choice[]>([]);
  const [loading, wait] = useState(true),
    [error, fail] = useState(''),
    [retry, again] = useState(0);
  useEffect(() => {
    let valid = true;
    wait(true);
    fail('');
    set([]);
    const timer = setTimeout(
      () =>
        api<Choice[]>('people', { company, department, keyword: query.trim() })
          .then((rows) => {
            if (valid) set(rows);
          })
          .catch((e) => {
            if (valid) fail(errorMessage(e));
          })
          .finally(() => {
            if (valid) wait(false);
          }),
      180,
    );
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [company, department, query, retry]);
  const duplicate = (r: Choice) =>
    members.some(
      (m) => m.therapist === r.value && (!m.valid_to || m.valid_to >= date),
    );
  const excess = members.length + selected.length > 100;
  return (
    <Modal
      open
      title="批量添加成员"
      width={640}
      centered
      onCancel={close}
      styles={{ body: { maxHeight: '70dvh', overflowY: 'auto' } }}
      okText={'加入清单（' + selected.length + '）'}
      cancelText="取消"
      okButtonProps={{
        disabled: !selected.length || excess || selected.some(duplicate),
      }}
      onOk={() =>
        add(
          selected.map((p) => ({
            therapist: p.value,
            person: p.label,
            member_role: 'Member',
            valid_from: date,
          })),
          selected.filter((p) => p.formal).map((p) => p.value),
        )
      }
    >
      <div className={s.stack}>
        <span className={s.dim}>
          {company} · {department}　已保存的历史记录将保留
        </span>
        <div className={s.line}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            style={{ maxWidth: 280 }}
            placeholder="搜索治疗师姓名或账号"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <Space>
            入组日期
            <DatePicker
              aria-label="批量入组日期"
              allowClear={false}
              value={dayjs(date)}
              disabledDate={(d) => d.format('YYYY-MM-DD') < today}
              onChange={(d) => d && pick(d.format('YYYY-MM-DD'))}
            />
          </Space>
        </div>
        {error && (
          <Alert
            type="error"
            title={error}
            action={<Button onClick={() => again((x) => x + 1)}>重试</Button>}
          />
        )}
        <ProTable<Choice>
          rowKey="value"
          dataSource={people}
          size="small"
          options={false}
          cardProps={false}
          tableAlertRender={false}
          search={false}
          toolBarRender={false}
          pagination={false}
          loading={loading}
          locale={{
            emptyText: '没有匹配的治疗师，请核对科室、人员档案及账号状态。',
          }}
          scroll={{ y: 275 }}
          onRow={(row) => ({
            style: { cursor: duplicate(row) ? 'default' : 'pointer' },
            onClick: (e) => {
              if (
                duplicate(row) ||
                (e.target as Element).closest('label,input,button')
              )
                return;
              choose(
                selected.some((x) => x.value === row.value)
                  ? selected.filter((x) => x.value !== row.value)
                  : [...selected, row],
              );
            },
          })}
          rowSelection={{
            preserveSelectedRowKeys: true,
            selectedRowKeys: selected.map((r) => r.value),
            getCheckboxProps: (r) => ({
              disabled: duplicate(r),
              'aria-label': '选择' + r.label,
            }),
            onChange: (keys) =>
              choose(
                [
                  ...new Map(
                    [...selected, ...people].map((p) => [p.value, p]),
                  ).values(),
                ].filter((r) => keys.includes(r.value)),
              ),
          }}
          columns={[
            {
              title: '治疗师',
              render: (_, r) => (
                <>
                  <strong>{r.label}</strong>
                  <small className={s.sub}>{r.value}</small>
                </>
              ),
            },
            {
              title: '身份',
              width: 96,
              render: (_, r) => (r.formal ? '正式' : '需核对带教'),
            },
            {
              title: '入组状态',
              width: 96,
              render: (_, r) =>
                duplicate(r) ? (
                  '已有记录'
                ) : (
                  <span className={s.good}>可加入</span>
                ),
            },
          ]}
        />
        <div className={s.dim}>
          可跨搜索选择，每次最多显示 50 名匹配人员。请在下一步设置职责与带教。
        </div>
        {selected.length > 0 && (
          <Space wrap>
            {selected.map((r) => (
              <Tag
                key={r.value}
                closable
                color={duplicate(r) ? 'red' : 'cyan'}
                onClose={() =>
                  choose(selected.filter((x) => x.value !== r.value))
                }
              >
                {r.label}
              </Tag>
            ))}
          </Space>
        )}
        {(excess || selected.some(duplicate)) && (
          <Alert
            type="warning"
            title={
              excess
                ? '每组最多 100 条成员记录。'
                : '所选日期与已有成员记录重叠。'
            }
          />
        )}
      </div>
    </Modal>
  );
}
