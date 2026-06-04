import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Circle,
  ListTodo,
  Plus,
  RotateCcw,
  Search,
  TimerReset,
  Trash2,
  X,
} from 'lucide-react';

const STORAGE_KEY = 'todo-reminder.tasks.v1';
const FILTERS = [
  { id: 'active', label: '进行中' },
  { id: 'today', label: '今天' },
  { id: 'overdue', label: '逾期' },
  { id: 'done', label: '已完成' },
  { id: 'all', label: '全部' },
];

const PRIORITIES = {
  low: { label: '低', weight: 1 },
  medium: { label: '中', weight: 2 },
  high: { label: '高', weight: 3 },
};

function toInputValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function nextHourValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() + 60);
  date.setSeconds(0, 0);
  return toInputValue(date);
}

function parseSavedTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function formatDateTime(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function isSameDay(value, now = new Date()) {
  const date = new Date(value);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function minutesUntil(value) {
  return Math.round((new Date(value).getTime() - Date.now()) / 60000);
}

function getTaskStatus(task) {
  if (task.completed) {
    return { id: 'done', label: '已完成' };
  }

  const minutes = minutesUntil(task.dueAt);
  if (minutes < 0) {
    return { id: 'overdue', label: `逾期 ${Math.abs(minutes)} 分钟` };
  }

  if (minutes <= 30) {
    return { id: 'soon', label: `${minutes} 分钟后` };
  }

  if (isSameDay(task.dueAt)) {
    return { id: 'today', label: '今天' };
  }

  return { id: 'upcoming', label: '待提醒' };
}

function createTaskId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function App() {
  const [tasks, setTasks] = useState(parseSavedTasks);
  const [form, setForm] = useState({
    title: '',
    dueAt: nextHourValue(),
    priority: 'medium',
    note: '',
  });
  const [filter, setFilter] = useState('active');
  const [query, setQuery] = useState('');
  const [permission, setPermission] = useState(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (permission !== 'granted') {
      return;
    }

    const dueTasks = tasks.filter(
      (task) => !task.completed && !task.notified && new Date(task.dueAt).getTime() <= Date.now(),
    );

    if (dueTasks.length === 0) {
      return;
    }

    dueTasks.forEach((task) => {
      new Notification('待办事项到点了', {
        body: `${task.title} · ${formatDateTime(task.dueAt)}`,
      });
    });

    setTasks((current) =>
      current.map((task) =>
        dueTasks.some((dueTask) => dueTask.id === task.id)
          ? { ...task, notified: true }
          : task,
      ),
    );
  }, [permission, tasks, nowTick]);

  const stats = useMemo(() => {
    const active = tasks.filter((task) => !task.completed);
    const overdue = active.filter((task) => new Date(task.dueAt).getTime() < Date.now());
    const today = active.filter((task) => isSameDay(task.dueAt));
    const done = tasks.filter((task) => task.completed);
    const next = active
      .filter((task) => new Date(task.dueAt).getTime() >= Date.now())
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))[0];

    return { active: active.length, overdue: overdue.length, today: today.length, done: done.length, next };
  }, [tasks, nowTick]);

  const filteredTasks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return tasks
      .filter((task) => {
        if (filter === 'active') return !task.completed;
        if (filter === 'today') return !task.completed && isSameDay(task.dueAt);
        if (filter === 'overdue') {
          return !task.completed && new Date(task.dueAt).getTime() < Date.now();
        }
        if (filter === 'done') return task.completed;
        return true;
      })
      .filter((task) => {
        if (!normalizedQuery) return true;
        return [task.title, task.note].some((value = '') =>
          value.toLowerCase().includes(normalizedQuery),
        );
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const dueDiff = new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
        if (dueDiff !== 0) return dueDiff;
        return PRIORITIES[b.priority].weight - PRIORITIES[a.priority].weight;
      });
  }, [tasks, filter, query, nowTick]);

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function addTask(event) {
    event.preventDefault();
    const title = form.title.trim();

    if (!title || !form.dueAt) {
      return;
    }

    const task = {
      id: createTaskId(),
      title,
      dueAt: new Date(form.dueAt).toISOString(),
      priority: form.priority,
      note: form.note.trim(),
      completed: false,
      notified: false,
      createdAt: new Date().toISOString(),
    };

    setTasks((current) => [task, ...current]);
    setForm({
      title: '',
      dueAt: nextHourValue(),
      priority: form.priority,
      note: '',
    });
    setFilter('active');
  }

  async function requestNotification() {
    if (typeof Notification === 'undefined') {
      setPermission('unsupported');
      return;
    }

    const result = await Notification.requestPermission();
    setPermission(result);
  }

  function toggleTask(id) {
    setTasks((current) =>
      current.map((task) => {
        if (task.id !== id) return task;

        const completed = !task.completed;
        return { ...task, completed, notified: completed ? task.notified : false };
      }),
    );
  }

  function snoozeTask(id, minutes) {
    const dueAt = new Date(Date.now() + minutes * 60000).toISOString();
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, dueAt, completed: false, notified: false } : task,
      ),
    );
  }

  function removeTask(id) {
    setTasks((current) => current.filter((task) => task.id !== id));
  }

  function clearDone() {
    setTasks((current) => current.filter((task) => !task.completed));
  }

  return (
    <main className="app-shell">
      <section className="topbar" aria-label="待办提醒概览">
        <div>
          <p className="eyebrow">Todo Reminder</p>
          <h1>待办事项提醒</h1>
        </div>
        <button
          className="notify-button"
          type="button"
          onClick={requestNotification}
          disabled={permission === 'granted' || permission === 'unsupported'}
        >
          {permission === 'granted' ? <BellRing size={18} /> : <Bell size={18} />}
          <span>{permission === 'granted' ? '提醒已开启' : permission === 'unsupported' ? '不支持通知' : '开启提醒'}</span>
        </button>
      </section>

      <section className="dashboard" aria-label="任务统计">
        <div className="metric">
          <span>进行中</span>
          <strong>{stats.active}</strong>
        </div>
        <div className="metric urgent">
          <span>逾期</span>
          <strong>{stats.overdue}</strong>
        </div>
        <div className="metric today">
          <span>今天</span>
          <strong>{stats.today}</strong>
        </div>
        <div className="metric">
          <span>已完成</span>
          <strong>{stats.done}</strong>
        </div>
        <div className="next-box">
          <CalendarClock size={18} />
          <div>
            <span>下一条提醒</span>
            <strong>{stats.next ? `${stats.next.title} · ${formatDateTime(stats.next.dueAt)}` : '暂无'}</strong>
          </div>
        </div>
      </section>

      <div className="workbench">
        <section className="task-composer" aria-label="新增待办">
          <div className="section-title">
            <ListTodo size={20} />
            <h2>新增待办</h2>
          </div>

          <form onSubmit={addTask}>
            <label>
              <span>事项</span>
              <input
                value={form.title}
                onChange={(event) => updateForm('title', event.target.value)}
                placeholder="例如：提交周报"
                maxLength={80}
              />
            </label>

            <div className="form-grid">
              <label>
                <span>提醒时间</span>
                <input
                  type="datetime-local"
                  value={form.dueAt}
                  onChange={(event) => updateForm('dueAt', event.target.value)}
                />
              </label>
              <label>
                <span>优先级</span>
                <select value={form.priority} onChange={(event) => updateForm('priority', event.target.value)}>
                  <option value="low">低</option>
                  <option value="medium">中</option>
                  <option value="high">高</option>
                </select>
              </label>
            </div>

            <label>
              <span>备注</span>
              <textarea
                value={form.note}
                onChange={(event) => updateForm('note', event.target.value)}
                placeholder="补充地点、材料或联系人"
                rows="4"
                maxLength={180}
              />
            </label>

            <button className="primary-button" type="submit">
              <Plus size={18} />
              <span>添加提醒</span>
            </button>
          </form>
        </section>

        <section className="task-board" aria-label="待办列表">
          <div className="board-toolbar">
            <div className="search-box">
              <Search size={17} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索事项或备注"
              />
              {query ? (
                <button type="button" onClick={() => setQuery('')} title="清空搜索">
                  <X size={16} />
                </button>
              ) : null}
            </div>

            <div className="filters" role="tablist" aria-label="筛选任务">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={filter === item.id ? 'active' : ''}
                  onClick={() => setFilter(item.id)}
                  role="tab"
                  aria-selected={filter === item.id}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTasks.length > 0 ? (
            <div className="task-list">
              {filteredTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  onToggle={toggleTask}
                  onSnooze={snoozeTask}
                  onRemove={removeTask}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <TimerReset size={34} />
              <p>当前没有匹配的待办</p>
            </div>
          )}

          {stats.done > 0 ? (
            <button className="clear-button" type="button" onClick={clearDone}>
              <RotateCcw size={16} />
              <span>清除已完成</span>
            </button>
          ) : null}
        </section>
      </div>
    </main>
  );
}

function TaskItem({ task, onToggle, onSnooze, onRemove }) {
  const status = getTaskStatus(task);

  return (
    <article className={`task-item ${task.completed ? 'is-done' : ''} status-${status.id}`}>
      <button
        className="check-button"
        type="button"
        onClick={() => onToggle(task.id)}
        title={task.completed ? '标记为未完成' : '标记为完成'}
      >
        {task.completed ? <CheckCircle2 size={24} /> : <Circle size={24} />}
      </button>

      <div className="task-content">
        <div className="task-heading">
          <h3>{task.title}</h3>
          <span className={`priority priority-${task.priority}`}>{PRIORITIES[task.priority].label}</span>
        </div>
        {task.note ? <p>{task.note}</p> : null}
        <div className="task-meta">
          <span>{formatDateTime(task.dueAt)}</span>
          <span>{status.label}</span>
        </div>
      </div>

      <div className="task-actions">
        {!task.completed ? (
          <button type="button" onClick={() => onSnooze(task.id, 10)} title="推迟 10 分钟">
            <TimerReset size={18} />
          </button>
        ) : null}
        <button type="button" onClick={() => onRemove(task.id)} title="删除">
          <Trash2 size={18} />
        </button>
      </div>
    </article>
  );
}

export default App;
