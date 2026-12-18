import { PlusOutlined, ReloadOutlined, TeamOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Input,
  Pagination,
  Result,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import {
  api,
  type Board,
  type Directory,
  type Editor,
  errorMessage,
  type Links,
  type Options,
  overview,
} from './service';
import s from './Team.module.css';
import TeamEditor from './TeamEditor';
import Workspace from './Workspace';

export default function TherapyTeams({ links = {} }: { links?: Links }) {
  const [opts, config] = useState<Options>(),
    [query, set] = useState({
      keyword: '',
      company: '',
      department: '',
      enabled: '',
      current: 1,
    }),
    [keyword, search] = useState('');
  const [list, results] = useState<Directory>(),
    [picked, pick] = useState(''),
    [tab, openTab] = useState('members'),
    [date, change] = useState('');
  const [data, show] = useState<Board>(),
    [error, fail] = useState(''),
    [detailError, problem] = useState(''),
    [version, refresh] = useState(0),
    [editor, edit] = useState<Editor>();
  const reload = () => refresh((v) => v + 1);
  useEffect(() => {
    let live = true;
    fail('');
    config(undefined);
    results(undefined);
    show(undefined);
    api<Options>('get_options')
      .then((o) => {
        if (live) {
          config(o);
          change((d) => d || o.site_today);
        }
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [version]);
  useEffect(() => {
    const timer = setTimeout(
      () =>
        set((q) =>
          q.keyword === keyword.trim()
            ? q
            : { ...q, keyword: keyword.trim(), current: 1 },
        ),
      260,
    );
    return () => clearTimeout(timer);
  }, [keyword]);
  useEffect(() => {
    if (!opts) return;
    let live = true;
    fail('');
    results(undefined);
    api<Directory>('get_teams', { ...query, page_size: 20 })
      .then((d) => {
        if (live) results(d);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [opts, query]);
  const selected = list?.data.find((r) => r.name === picked) || list?.data[0];
  const id = selected?.name;
  useEffect(() => {
    if (!selected?.name || !date) return;
    let live = true;
    show(undefined);
    problem('');
    overview(selected.name, date)
      .then((b) => {
        if (live) show(b);
      })
      .catch((e) => {
        if (live) problem(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [selected, date]);
  function filter(p: Partial<typeof query>) {
    pick('');
    set({ ...query, ...p, current: p.current || 1 });
  }
  if (!opts)
    return error ? (
      <Result
        title="无法加载治疗组管理"
        subTitle={error}
        status="warning"
        extra={<Button onClick={reload}>重试</Button>}
      />
    ) : (
      <Skeleton active />
    );
  return (
    <div className={s.shell}>
      <div className={s.bar}>
        <Space wrap>
          <Input.Search
            aria-label="搜索治疗组或成员"
            allowClear
            value={keyword}
            onChange={(e) => search(e.target.value)}
            placeholder="组名、编号、组长或成员"
            style={{ width: 233 }}
          />
          {(['company', 'department'] as const).map((field, i) => (
            <Select
              key={field}
              aria-label={i ? '医疗科室' : '机构'}
              placeholder={i ? '全部科室' : '全部机构'}
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: 148 }}
              options={i ? opts.departments : opts.companies}
              value={query[field] || undefined}
              onChange={(v) => filter({ [field]: v || '' })}
            />
          ))}
        </Space>
        <Space>
          <Button
            aria-label="刷新治疗组"
            icon={<ReloadOutlined />}
            onClick={reload}
          />
          {opts.can_create && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => edit({ action: 'new' })}
            >
              新增治疗组
            </Button>
          )}
        </Space>
      </div>
      {error && (
        <Alert
          title={error}
          type="error"
          showIcon
          action={<Button onClick={reload}>重试</Button>}
        />
      )}
      <div className={s.layout}>
        <ProCard className={s.panel} styles={{ body: { padding: 0 } }}>
          <div className={s.dir}>
            <div className={s.groupTitle}>
              <div className={s.inline}>
                <TeamOutlined />
                <h3>治疗组目录</h3>
                <Tag>{list?.total ?? '—'}</Tag>
              </div>
              <Segmented
                block
                aria-label="筛选启停状态"
                value={query.enabled || 'all'}
                options={[
                  { label: '全部', value: 'all' },
                  { label: '启用', value: '1' },
                  { label: '停用', value: '0' },
                ]}
                onChange={(v) => filter({ enabled: v === 'all' ? '' : v })}
              />
            </div>
            <div className={s.teams}>
              {list
                ? list.data.map((t) => (
                    <button
                      type="button"
                      key={t.name}
                      aria-label={t.team_name}
                      aria-pressed={id === t.name}
                      className={s.team}
                      onClick={() => {
                        pick(t.name || '');
                        openTab('members');
                      }}
                    >
                      <span className={s.line}>
                        <strong>{t.team_name}</strong>
                        <span className={t.enabled ? s.good : s.dim}>
                          {t.enabled
                            ? (t.member_count ?? '—') + ' 人'
                            : '已停用'}
                        </span>
                      </span>
                      <span className={s.sub}>
                        组长 {t.leader} · {t.department}
                      </span>
                      <span className={s.sub}>{t.company}</span>
                    </button>
                  ))
                : !error && <Skeleton active />}
              {list && !list.total && (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="暂无匹配的治疗组"
                />
              )}
            </div>
            {list && list.total > 20 && (
              <Pagination
                simple
                size="small"
                total={list.total}
                pageSize={20}
                current={query.current}
                onChange={(current) => filter({ current })}
              />
            )}
          </div>
        </ProCard>
        {!id && list ? (
          <ProCard>
            <Empty description="暂无治疗组，请调整筛选条件或新增治疗组。" />
          </ProCard>
        ) : detailError && id ? (
          <Result
            status="warning"
            title="无法打开治疗组"
            subTitle={detailError}
            extra={<Button onClick={reload}>重试</Button>}
          />
        ) : data && data.team.name === id && data.date === date ? (
          <Workspace
            key={id + date}
            data={data}
            tab={tab}
            openTab={openTab}
            links={links}
            edit={edit}
            today={opts.site_today}
            change={change}
          />
        ) : (
          !error && (
            <ProCard>
              <Skeleton active paragraph={{ rows: 6 }} />
            </ProCard>
          )
        )}
      </div>
      {editor && (
        <TeamEditor
          editor={editor}
          opts={opts}
          links={links}
          close={() => edit(undefined)}
          saved={(name) => {
            edit(undefined);
            search('');
            set({
              keyword: '',
              company: '',
              department: '',
              enabled: '',
              current: 1,
            });
            pick(name);
            openTab('members');
            reload();
          }}
        />
      )}
    </div>
  );
}
