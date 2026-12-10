import { SearchOutlined } from '@ant-design/icons';
import { Button, Input } from 'antd';
import { useState } from 'react';
import ui from './intake.module.css';

export default function DirectorySearch({
  label,
  onSearch,
}: {
  label: string;
  onSearch: (keyword: string) => void;
}) {
  const [text, setText] = useState('');
  return (
    <form
      className={ui.quickSearch}
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text.trim());
      }}
    >
      <Input
        type="search"
        variant="outlined"
        aria-label={label}
        placeholder={label}
        value={text}
        allowClear
        prefix={
          <Button
            type="text"
            size="small"
            htmlType="submit"
            aria-label={`查询 · ${label}`}
            icon={<SearchOutlined aria-hidden="true" />}
          />
        }
        onChange={(event) => {
          setText(event.target.value);
          if (!event.target.value) onSearch('');
        }}
      />
    </form>
  );
}
