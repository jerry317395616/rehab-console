import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  ProCard,
  ProForm,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
} from 'antd';
import { useState } from 'react';
import * as S from './service';
import { Questions, Reason, Schedule, Status } from './shared';
import css from './styles.module.css';

const key = (prefix: string) =>
  prefix + crypto.randomUUID().replaceAll('-', '');
const question = (label = '') => ({
  key: key('q'),
  label,
  kind: 'Text',
  choices: [],
  required: true,
});
const node = () => ({ key: key('n'), label: '', offset_days: 0 });
const kinds: Record<string, string> = {
  Text: '文字',
  YesNo: '是 / 否',
  Choice: '单选',
  MultiChoice: '多选',
  Scale: '评分',
};
const required = [{ required: true, message: '请填写此项' }];
export function TemplateEditor({
  actions,
  data,
  copy = false,
}: {
  actions: S.Actions;
  data?: S.Template;
  copy?: boolean;
}) {
  const { options, write, dirty, busy } = actions;
  const [form] = Form.useForm();
  const mode = Form.useWatch('mode', form) || data?.rules.mode || 'Nodes';
  const [initial] = useState(() => ({
    company:
      data?.template.company ||
      (options.companies.length === 1 ? options.companies[0].name : undefined),
    title: data?.template.title || '出院康复随访',
    followup_type: data?.template.followup_type || '出院随访',
    reference: data?.template.reference,
    mode: 'Nodes',
    nodes: [{ ...node(), label: '首次随访' }],
    questions: [
      question('出院后日常活动有哪些变化？'),
      question('康复安排执行情况如何，有哪些困难？'),
      { ...question('是否有需要进一步沟通的事项？'), required: false },
    ],
    ...data?.rules,
  }));
  return (
    <ProForm
      form={form}
      disabled={busy}
      submitter={false}
      initialValues={initial}
      onValuesChange={dirty}
      onFinish={async (v) => {
        const rules: S.Rules = {
          schema: initial.schema || 'rehab-followup-v2',
          mode: v.mode,
          interval_days: v.mode === 'Nodes' ? null : v.interval_days,
          repeat_count: v.mode === 'Nodes' ? null : v.repeat_count,
          nodes:
            v.mode === 'Fixed'
              ? []
              : v.nodes.map((n: S.Rules['nodes'][number]) => ({
                  ...n,
                  key: n.key || key('n'),
                })),
          questions: v.questions.map((q: S.Question) => ({
            ...q,
            key: q.key || key('q'),
            required: !!q.required,
            choices: ['Choice', 'MultiChoice'].includes(q.kind)
              ? q.choices || []
              : [],
          })),
        };
        const payload = {
          title: v.title,
          followup_type: v.followup_type,
          reference: v.reference,
          rules,
        };
        await write(
          data && !copy ? 'update_template' : 'create_template',
          data && !copy
            ? { ...S.version(data.template), ...payload }
            : {
                company: v.company,
                ...payload,
                ...(copy && data ? { copy_from: data.template.name } : {}),
              },
          (r) => ({ kind: 'Template', name: r.target_name }),
        );
        return false;
      }}
    >
      <div className={css.stack}>
        {!data && (
          <Alert
            type="info"
            showIcon
            title="以下为可编辑的通用示例。请按院内要求填写依据和随访节点，保存草稿后再审核发布。"
          />
        )}
        <ProCard
          title={copy ? '创建新版本' : data ? '编辑草稿' : '新建模板'}
          size="small"
          variant="outlined"
        >
          <div className={css.grid}>
            <ProFormText
              name="title"
              label="模板名称"
              rules={required}
              fieldProps={{ maxLength: 140 }}
            />
            <ProFormText
              name="followup_type"
              label="随访类型"
              rules={required}
              fieldProps={{ maxLength: 100 }}
            />
            <ProFormSelect
              name="company"
              label="适用机构"
              disabled={!!data}
              rules={required}
              options={options.companies.map(({ name }) => ({
                label: name,
                value: name,
              }))}
            />
            <ProFormSelect
              name="mode"
              label="随访周期"
              allowClear={false}
              options={[
                { label: '指定节点', value: 'Nodes' },
                { label: '固定间隔', value: 'Fixed' },
                { label: '间隔与节点组合', value: 'Combined' },
              ]}
            />
          </div>
          {mode !== 'Nodes' && (
            <div className={css.grid}>
              <Form.Item name="interval_days" label="间隔天数" rules={required}>
                <InputNumber min={1} max={3660} precision={0} />
              </Form.Item>
              <Form.Item
                name="repeat_count"
                label="总次数（含起始日）"
                rules={required}
              >
                <InputNumber min={1} max={100} precision={0} />
              </Form.Item>
            </div>
          )}
          {mode !== 'Fixed' && (
            <Form.List name="nodes">
              {(fields, { add, remove }) => (
                <>
                  {fields.map(({ key: id, name }) => (
                    <div className={css.node} key={id}>
                      <Form.Item
                        name={[name, 'label']}
                        label="节点名称"
                        rules={required}
                      >
                        <Input maxLength={120} />
                      </Form.Item>
                      <Form.Item
                        name={[name, 'offset_days']}
                        label="距起始日（天）"
                        rules={required}
                      >
                        <InputNumber min={0} max={3660} precision={0} />
                      </Form.Item>
                      <Button
                        aria-label="删除节点"
                        disabled={fields.length === 1}
                        onClick={() => remove(name)}
                        icon={<DeleteOutlined />}
                      />
                    </div>
                  ))}
                  <Space wrap>
                    <Button
                      icon={<PlusOutlined />}
                      onClick={() => add(node())}
                      disabled={fields.length >= 100}
                    >
                      添加节点
                    </Button>
                    <small>0 表示起始日，同一天只生成一次任务。</small>
                  </Space>
                </>
              )}
            </Form.List>
          )}
        </ProCard>
        <ProCard title="随访问题" size="small" variant="outlined">
          <Form.List name="questions">
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key: id, name }) => (
                  <div key={id} className={css.question}>
                    <div className={css.node}>
                      <Form.Item
                        name={[name, 'label']}
                        label={`问题 ${name + 1}`}
                        rules={required}
                      >
                        <Input maxLength={200} />
                      </Form.Item>
                      <Form.Item name={[name, 'kind']} label="回答方式">
                        <Select
                          options={Object.entries(kinds)
                            .filter(
                              ([k]) =>
                                k !== 'Scale' &&
                                (initial.schema !== 'rehab-followup-v1' ||
                                  k !== 'MultiChoice'),
                            )
                            .map(([value, label]) => ({ value, label }))}
                        />
                      </Form.Item>
                      <Button
                        aria-label="删除问题"
                        disabled={fields.length === 1}
                        onClick={() => remove(name)}
                        icon={<DeleteOutlined />}
                      />
                    </div>
                    <Form.Item noStyle shouldUpdate>
                      {() =>
                        ['Choice', 'MultiChoice'].includes(
                          form.getFieldValue(['questions', name, 'kind']),
                        ) ? (
                          <Form.Item
                            name={[name, 'choices']}
                            label="选项（按回车添加）"
                            rules={[
                              {
                                type: 'array',
                                min: 2,
                                max: 20,
                                required: true,
                                message: '请填写 2 至 20 个选项',
                              },
                            ]}
                          >
                            <Select mode="tags" tokenSeparators={['，', ',']} />
                          </Form.Item>
                        ) : null
                      }
                    </Form.Item>
                    <Form.Item
                      noStyle
                      name={[name, 'required']}
                      valuePropName="checked"
                    >
                      <Checkbox>必答</Checkbox>
                    </Form.Item>
                  </div>
                ))}
                <Button
                  icon={<PlusOutlined />}
                  disabled={fields.length >= 40}
                  onClick={() => add(question())}
                >
                  添加问题
                </Button>
              </>
            )}
          </Form.List>
        </ProCard>
        <ProFormTextArea
          label="模板依据"
          name="reference"
          placeholder="填写本机构随访制度或经确认的使用依据"
          rules={required}
          fieldProps={{ maxLength: 4000 }}
        />
        <div className={css.footer}>
          <Button type="primary" htmlType="submit" loading={busy}>
            保存模板草稿
          </Button>
        </div>
      </div>
    </ProForm>
  );
}
export function TemplateView({
  actions,
  data,
}: {
  actions: S.Actions;
  data: S.Template;
}) {
  const [edit, setEdit] = useState('');
  const t = data.template;
  const canEdit = !data.rules.questions.some((q) => q.source || q.scale);
  if (edit === 'edit' || edit === 'copy')
    return (
      <TemplateEditor actions={actions} data={data} copy={edit === 'copy'} />
    );
  return (
    <>
      <ProCard
        title={t.title}
        extra={<Status value={t.status} />}
        size="small"
        variant="outlined"
      >
        <p>
          {t.company} · {t.followup_type} · 版本 {t.version}
        </p>
        <Schedule rules={data.rules} />
        <Questions questions={data.rules.questions} />
        <p>模板依据　{t.reference}</p>
        {t.review_note && <p>审核说明　{t.review_note}</p>}
        {t.retirement_reason && <p>停用原因　{t.retirement_reason}</p>}
        {!canEdit && (
          <Alert
            type="info"
            title="此模板含题库来源或评分规则，请在原生随访题库中维护。"
          />
        )}
        <Space wrap>
          {canEdit && data.can_edit && (
            <Button onClick={() => actions.guard(() => setEdit('edit'))}>
              编辑草稿
            </Button>
          )}
          {canEdit && actions.options.can_plan && t.status !== 'Draft' && (
            <Button onClick={() => actions.guard(() => setEdit('copy'))}>
              复制为新版本
            </Button>
          )}
          {data.can_change && (
            <Button
              danger
              onClick={() =>
                actions.guard(() => setEdit(edit === 'retire' ? '' : 'retire'))
              }
            >
              {edit === 'retire' ? '取消停用' : '停用模板'}
            </Button>
          )}
        </Space>
      </ProCard>
      {edit === 'retire' ? (
        <Reason
          key="retire"
          actions={actions}
          title="确认停用"
          hint="停用原因"
          danger
          onSubmit={(reason) =>
            actions.write('change_template', {
              ...S.version(t),
              action: 'retire',
              reason,
            })
          }
        />
      ) : (
        data.can_publish && (
          <Reason
            key="publish"
            actions={actions}
            title="审核发布"
            hint="临床审核说明"
            confirm="已核对模板、节点和适用范围，确认替换同系列已发布版本"
            onSubmit={(reason) =>
              actions.write('change_template', {
                ...S.version(t),
                action: 'publish',
                reason,
              })
            }
          />
        )
      )}
    </>
  );
}
