const taskList = document.querySelector('#task-list');
const emptyState = document.querySelector('#empty-state');
const notice = document.querySelector('#notice');
const addForm = document.querySelector('#add-form');
const newTaskInput = document.querySelector('#new-task');
const filters = [...document.querySelectorAll('[data-filter]')];
const editDialog = document.querySelector('#edit-dialog');
const editForm = document.querySelector('#edit-form');
const editInput = document.querySelector('#edit-task');

let tasks = [];
let activeFilter = 'all';
let editingTaskId = null;

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long', month: 'long', day: 'numeric',
});
document.querySelector('#today-label').textContent = dateFormatter.format(new Date());

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to complete that action.');
  return data;
}

function showError(message = '') {
  notice.textContent = message;
}

function visibleTasks() {
  if (activeFilter === 'active') return tasks.filter((task) => !task.completed);
  if (activeFilter === 'completed') return tasks.filter((task) => task.completed);
  return tasks;
}

function render() {
  const activeCount = tasks.filter((task) => !task.completed).length;
  const completedCount = tasks.length - activeCount;
  document.querySelector('#all-count').textContent = tasks.length;
  document.querySelector('#active-count').textContent = activeCount;
  document.querySelector('#completed-count').textContent = completedCount;
  document.querySelector('#remaining-count').textContent = `${activeCount} ${activeCount === 1 ? 'task' : 'tasks'} left`;

  taskList.replaceChildren();
  const shown = visibleTasks();
  for (const task of shown) {
    const row = document.createElement('li');
    row.className = `task-row${task.completed ? ' is-complete' : ''}`;

    const checkbox = document.createElement('button');
    checkbox.className = 'task-check';
    checkbox.type = 'button';
    checkbox.setAttribute('role', 'checkbox');
    checkbox.setAttribute('aria-checked', String(task.completed));
    checkbox.setAttribute('aria-label', `${task.completed ? 'Mark incomplete' : 'Complete'}: ${task.title}`);
    checkbox.addEventListener('click', () => updateTask(task.id, { completed: !task.completed }));

    const title = document.createElement('span');
    title.className = 'task-title';
    title.textContent = task.title;

    const actions = document.createElement('div');
    actions.className = 'task-actions';
    const editButton = document.createElement('button');
    editButton.className = 'task-action';
    editButton.type = 'button';
    editButton.textContent = 'Edit';
    editButton.setAttribute('aria-label', `Edit ${task.title}`);
    editButton.addEventListener('click', () => openEditor(task));

    const deleteButton = document.createElement('button');
    deleteButton.className = 'task-action delete';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete';
    deleteButton.setAttribute('aria-label', `Delete ${task.title}`);
    deleteButton.addEventListener('click', () => deleteTask(task.id));

    actions.append(editButton, deleteButton);
    row.append(checkbox, title, actions);
    taskList.append(row);
  }

  const noTasks = shown.length === 0;
  emptyState.hidden = !noTasks;
  taskList.hidden = noTasks;
  if (noTasks) {
    const title = document.querySelector('#empty-title');
    const copy = document.querySelector('#empty-copy');
    if (activeFilter === 'completed' && tasks.length) {
      title.textContent = 'Nothing checked off yet.';
      copy.textContent = 'Finished tasks will find a home here.';
    } else if (activeFilter === 'active' && tasks.length) {
      title.textContent = 'All caught up.';
      copy.textContent = 'You have finished everything on your list.';
    } else {
      title.textContent = 'A fresh start.';
      copy.textContent = 'Add a task above and make today yours.';
    }
  }
}

async function loadTasks() {
  try {
    tasks = await request('/api/tasks');
    showError();
    render();
  } catch (error) {
    showError(error.message);
  }
}

async function updateTask(id, changes) {
  try {
    await request(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify(changes),
    });
    await loadTasks();
  } catch (error) {
    showError(error.message);
  }
}

async function deleteTask(id) {
  try {
    await request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await loadTasks();
  } catch (error) {
    showError(error.message);
  }
}

function openEditor(task) {
  editingTaskId = task.id;
  editInput.value = task.title;
  editDialog.showModal();
  editInput.focus();
}

filters.forEach((button) => {
  button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    filters.forEach((filter) => {
      const selected = filter === button;
      filter.classList.toggle('is-active', selected);
      filter.setAttribute('aria-selected', String(selected));
    });
    render();
  });
});

addForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = newTaskInput.value.trim();
  if (!title) return;
  try {
    await request('/api/tasks', { method: 'POST', body: JSON.stringify({ title }) });
    newTaskInput.value = '';
    activeFilter = 'all';
    filters.forEach((filter) => {
      const selected = filter.dataset.filter === 'all';
      filter.classList.toggle('is-active', selected);
      filter.setAttribute('aria-selected', String(selected));
    });
    await loadTasks();
    newTaskInput.focus();
  } catch (error) {
    showError(error.message);
  }
});

editForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = editInput.value.trim();
  if (!title || !editingTaskId) return;
  try {
    await request(`/api/tasks/${encodeURIComponent(editingTaskId)}`, {
      method: 'PATCH', body: JSON.stringify({ title }),
    });
    editDialog.close();
    await loadTasks();
  } catch (error) {
    showError(error.message);
  }
});

document.querySelector('#cancel-edit').addEventListener('click', () => editDialog.close());
editDialog.addEventListener('close', () => { editingTaskId = null; });

loadTasks();
