import {
  FileTextOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Drawer,
  Empty,
  Input,
  Pagination,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Tree,
  Typography,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import css from './hub.module.less';
import * as S from './service';
import { Paper } from './TemplatePaper';

export function FieldLibrary({
  options,
  kind,
  onInsert,
}: {
  options: S.Options;
  kind?: string;
  onInsert?: (k: string) => void;
}) {
  const [term, search] = useState('');
  const groups = options.field_groups ?? {
    通用字段: Object.keys(options.placeholders),
  };
  const contains = (key: string) =>
    (!kind || kind === 'Chart' || !options.chart_only?.includes(key)) &&
    (options.placeholders[key] + key).includes(term.trim());
  return (
    <div className={css.library}>
      <Input
        allowClear
        aria-label="查找字段"
        placeholder="搜索字段名称或标识"
        value={term}
        prefix={<SearchOutlined />}
        onChange={(e) => search(e.target.value)}
      />
      {Object.entries(groups).map(([name, keys]) => {
        const rows = keys.filter(contains);
        return (
          rows.length > 0 && (
            <section key={name}>
              <strong>{name}</strong>
              {rows.map((k) => {
                const sample = options.sample?.[k];
                const label = options.placeholders[k];
                return onInsert ? (
                  <Button
                    type="text"
                    key={k}
                    title={'插入 ' + label}
                    onClick={() => onInsert(k)}
                  >
                    <PlusOutlined />
                    {label}
                  </Button>
                ) : (
                  <div key={k} className={css.field}>
                    <strong>{label}</strong>{' '}
                    <Typography.Text copyable>
                      {'{{' + k + '}}'}
                    </Typography.Text>
                    <small>
                      {options.chart_only?.includes(k) ? '仅康复病历' : '通用'}{' '}
                      {typeof sample === 'string'
                        ? ' · 示例 ' + sample
                        : ' · 单独占一段，使用本次就诊中勾选的资料'}
                    </small>
                  </div>
                );
              })}
            </section>
          )
        );
      })}
      {!Object.keys(options.placeholders).some(contains) && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="没有匹配的字段"
        />
      )}
    </div>
  );
}
type Params = {
  view: string;
  search?: string;
  scope?: string;
  company?: string;
  document_kind?: string;
  category_name?: string;
  status?: string;
  page: number;
  page_size: number;
};
const list = (values: Record<string, string>) =>
  Object.entries(values).map(([value, label]) => ({ value, label }));
const colors: Record<string, string> = {
  Published: 'success',
  'In Review': 'processing',
  Rejected: 'error',
  Draft: 'gold',
};
type HubProps = {
  options: S.Options;
  initialView?: string;
  reviewOnly?: boolean;
  reload: number;
  create: () => void;
  view: (name: string) => void;
  categories: () => void;
};
export default function TemplateHub({
  options,
  initialView,
  reviewOnly,
  reload,
  create,
  view,
  categories,
}: HubProps) {
  const [params, set] = useState<Params>({
    page: 1,
    page_size: 20,
    view: reviewOnly ? 'review' : initialView || 'all',
  });
  const [keyword, search] = useState('');
  const [term, narrow] = useState('');
  const [refresh, bump] = useState(0);
  const [result, store] = useState<Awaited<ReturnType<typeof S.directory>>>();
  const [selected, select] = useState<string>();
  const [sample, preview] = useState<S.Preview>();
  const [error, fail] = useState('');
  const [problem, warn] = useState('');
  const [fields, show] = useState(false);
  const hub = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const root = hub.current;
    if (!root) return;
    const observer = new ResizeObserver(([entry]) =>
      setCompact(entry.contentRect.width <= 900),
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  const previewPane = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false);
  const rows = result?.rows || [];
  const current = rows.find((r) => r.name === selected);
  const update = (changes: Partial<Params>) =>
    set((p) => ({ ...p, page: 1, ...changes }));
  const queryKey = useMemo(
    () => ({ params, refresh, reload }),
    [params, refresh, reload],
  );
  useEffect(() => {
    let active = true;
    fail('');
    store(undefined);
    preview(undefined);
    S.directory({ ...queryKey.params })
      .then((r) => {
        if (!active) return;
        store(r);
        select((id) =>
          r.rows.some((row) => row.name === id) ? id : r.rows[0]?.name,
        );
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [queryKey]);
  useEffect(() => {
    let active = true;
    preview(undefined);
    warn('');
    if (current)
      S.preview(current.name)
        .then((r) => {
          if (active) preview(r);
        })
        .catch((e) => {
          if (active) warn(errorMessage(e));
        });
    return () => {
      active = false;
    };
  }, [current]);
  const all = options.categories.filter(
    (c) => !params.company || c.company === params.company,
  );
  const count = (name: string) => Number(result?.category_counts?.[name] ?? 0);
  const label = (item: S.Category) =>
    item.category_title +
    (item.enabled ? '' : ' · 停用') +
    (!params.company && options.companies.length > 1
      ? ' · ' + item.company
      : '');
  const node = (c: S.Category, n: number) => ({
    key: c.name,
    title: (
      <span className={css.treeName}>
        {label(c)}
        <small>{n}</small>
      </span>
    ),
  });
  const tree = all
    .filter((c) => !c.parent_category)
    .map((c) => {
      const children = all.filter((d) => d.parent_category === c.name);
      const match = label(c).includes(term);
      return {
        match,
        ...node(
          c,
          count(c.name) + children.reduce((n, d) => n + count(d.name), 0),
        ),
        children: children
          .filter((d) => match || label(d).includes(term))
          .map((d) => node(d, count(d.name))),
      };
    })
    .filter((n) => n.children.length || n.match);
  const paper = (embedded = false) => (
    <>
      {problem ? (
        <Alert showIcon type="error" title={problem} />
      ) : sample?.body ? (
        <Paper sample={sample} embedded={embedded} />
      ) : current && !sample ? (
        <Spin />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={current ? '此草稿还没有正文' : '请选择模板查看示例'}
        />
      )}
    </>
  );
  const filter = (
    key: 'document_kind' | 'scope' | 'status' | 'company',
    placeholder: string,
    values: S.Option[],
  ) => (
    <Select
      allowClear
      placeholder={placeholder}
      aria-label={placeholder}
      value={params[key]}
      options={values}
      onChange={(v) =>
        update({
          [key]: v,
          ...(key === 'company' ? { category_name: undefined } : {}),
        })
      }
    />
  );
  return (
    <div ref={hub} className={css.hub}>
      <div className={css.top}>
        {reviewOnly ? (
          <Typography.Text type="secondary">
            仅列出授权范围内由他人提交的待审模板。请核对正文、示例预览及版本差异。
          </Typography.Text>
        ) : (
          <>
            <Tabs
              size="small"
              activeKey={params.view}
              items={[
                { key: 'all', label: '模板库' },
                { key: 'mine', label: '我的模板' },
                ...(options.can_review
                  ? [{ key: 'review', label: '待我审核' }]
                  : []),
              ]}
              onChange={(view) => update({ view, status: undefined })}
            />
            <Space wrap size={6}>
              <Button onClick={categories} icon={<FolderOpenOutlined />}>
                文档分类
              </Button>
              <Button onClick={() => show(true)} icon={<SettingOutlined />}>
                字段管理
              </Button>
              <Button
                onClick={create}
                type="primary"
                icon={<PlusOutlined aria-hidden />}
              >
                新增模板
              </Button>
            </Space>
          </>
        )}
      </div>
      <div className={css.filters}>
        <Input.Search
          allowClear
          aria-label="模板名称"
          placeholder="搜索模板名称"
          value={keyword}
          onChange={(e) => search(e.target.value)}
          onSearch={(v) => update({ search: v.trim() || undefined })}
        />
        <Select
          className={css.mobileCategory}
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          aria-label="选择分类"
          placeholder="全部分类"
          value={params.category_name}
          options={all.map((c) => ({ value: c.name, label: label(c) }))}
          onChange={(v) => update({ category_name: v })}
        />
        {filter('document_kind', '全部用途', list(S.kinds))}
        {filter('scope', '适用范围', list(S.scopes))}
        {params.view !== 'review' &&
          filter('status', '全部状态', list(S.states))}
        {filter('company', '全部机构', options.companies)}
        <Space>
          <Button
            onClick={() => {
              search('');
              narrow('');
              set({ view: params.view, page: 1, page_size: params.page_size });
            }}
          >
            重置
          </Button>
          <Button
            aria-label="刷新模板"
            icon={<ReloadOutlined />}
            onClick={() => bump((n) => n + 1)}
          />
        </Space>
      </div>
      <div className={css.columns}>
        <ProCard
          className={css.side}
          size="small"
          title="文档分类"
          extra={
            !reviewOnly && (
              <Button
                type="text"
                size="small"
                aria-label="管理分类"
                icon={<SettingOutlined />}
                onClick={categories}
              />
            )
          }
        >
          <Input
            allowClear
            size="small"
            prefix={<SearchOutlined />}
            value={term}
            aria-label="搜索分类"
            placeholder="查找分类"
            onChange={(e) => narrow(e.target.value.trim())}
          />
          <Tree
            defaultExpandAll
            key={term + params.company + all.length}
            blockNode
            selectedKeys={[params.category_name || 'all']}
            onSelect={(keys) =>
              update({
                category_name:
                  keys[0] && keys[0] !== 'all' ? String(keys[0]) : undefined,
              })
            }
            treeData={[
              {
                key: 'all',
                title: (
                  <span className={css.treeName}>
                    全部分类
                    <small>
                      {Object.values(result?.category_counts || {}).reduce(
                        (a, b) => a + Number(b),
                        0,
                      )}
                    </small>
                  </span>
                ),
              },
              ...tree,
            ]}
          />
        </ProCard>
        <div className={css.center}>
          {error ? (
            <Alert
              showIcon
              type="error"
              title={error}
              action={<Button onClick={() => bump((n) => n + 1)}>重试</Button>}
            />
          ) : (
            <div className={css.scroll}>
              <ProTable<S.Header>
                rowKey="name"
                loading={!result}
                options={false}
                toolBarRender={false}
                search={false}
                pagination={false}
                dataSource={rows}
                size="small"
                tableLayout="fixed"
                cardBordered={false}
                locale={{
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={
                        params.view === 'review'
                          ? '当前没有待您审核的模板'
                          : '当前筛选范围内暂无病历模板。'
                      }
                    />
                  ),
                }}
                onRow={(row) => ({
                  onClick: (e) => {
                    if (!(e.target as HTMLElement).closest('button'))
                      previewIfChanged(row.name);
                  },
                  className: row.name === selected ? css.selected : '',
                })}
                columns={[
                  {
                    title: '模板名称 / 用途',
                    dataIndex: 'template_title',
                    render: (_, r) => (
                      <div className={css.cell}>
                        <button
                          type="button"
                          onClick={() => previewIfChanged(r.name)}
                        >
                          <FileTextOutlined /> {r.template_title}
                        </button>
                        <small>
                          {S.kinds[r.document_kind]} · V{r.revision} ·{' '}
                          {options.categories.find((c) => c.name === r.category)
                            ?.category_title || r.category}
                        </small>
                        <small className={css.mobileScope}>
                          {S.scopes[r.scope]} · {r.department || r.company}
                        </small>
                      </div>
                    ),
                  },
                  {
                    title: '适用范围',
                    width: '24%',
                    hideInTable: compact,
                    render: (_, r) => (
                      <div className={css.cell}>
                        {S.scopes[r.scope]}
                        <small>{r.department || r.company}</small>
                      </div>
                    ),
                  },
                  {
                    title: '状态',
                    width: compact ? 76 : 82,
                    render: (_, r) => (
                      <Tag color={colors[r.status]}>{S.states[r.status]}</Tag>
                    ),
                  },
                  {
                    title: '操作',
                    width: compact ? 62 : 72,
                    render: (_, r) => (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => view(r.name)}
                      >
                        {params.view === 'review' ? '审核' : '查看'}
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          )}
          <div className={css.foot}>
            <Pagination
              size="small"
              current={params.page}
              pageSize={params.page_size}
              total={result?.total ?? 0}
              showTotal={(n) => '共 ' + n + ' 条'}
              showSizeChanger={false}
              onChange={(page) => update({ page })}
            />
          </div>
        </div>
        <div ref={previewPane} className={css.viewer}>
          <div className={css.line}>
            <strong>模板预览</strong>
            {current && (
              <Button type="link" size="small" onClick={() => expand(true)}>
                放大查看
              </Button>
            )}
          </div>
          {current && (
            <div className={css.cell}>
              <strong>{current.template_title}</strong>
              <small>
                V{current.revision} · {current.modified.slice(0, 16)} 更新
              </small>
            </div>
          )}
          {paper(true)}
        </div>
      </div>
      <Drawer
        title="字段管理"
        open={fields}
        size="min(420px, 100vw)"
        onClose={() => show(false)}
      >
        <Typography.Paragraph type="secondary">
          字段由系统统一维护。点击复制标识，或在 Writer
          中直接插入。预览仅使用示例数据。
        </Typography.Paragraph>
        <FieldLibrary options={options} />
      </Drawer>
      <Drawer
        title={current?.template_title || '模板预览'}
        open={expanded}
        size="min(840px,100vw)"
        onClose={() => expand(false)}
      >
        {expanded && paper()}
      </Drawer>
    </div>
  );
  function previewIfChanged(id: string) {
    if (selected !== id) {
      preview(undefined);
      select(id);
    }
    if (!previewPane.current?.offsetWidth) expand(true);
  }
}
