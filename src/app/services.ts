/**
 * Composition root: wires the data layer into the use cases the pages call.
 * Pages never touch storage, fetch or the share sheet directly.
 */
import { ContentRepository, type LoadedSchedule } from '../core/content/content-repository.ts';
import { err, ok, type Result } from '../core/error/result.ts';
import { browserStore } from '../core/storage/key-value-store.ts';
import { HistoryRepository } from '../features/history/data/history-repository.ts';
import { buildHistoryCsv, sentFilesForGroup, type HistoryEntry } from '../features/history/domain/history.ts';
import { LiveScheduleRepository, newestSchedule } from '../features/schedule/data/live-schedule-repository.ts';
import { groupKey, type Group } from '../features/schedule/domain/group.ts';
import { buildMyGroups, findGroup, sessionNote, type MyGroups, type SessionNote } from '../features/schedule/domain/my-groups.ts';
import { ShareService } from '../features/sending/data/share-service.ts';
import { captionValues, renderCaption, sampleCaptionValues } from '../features/sending/domain/caption.ts';
import { SettingsRepository } from '../features/settings/data/settings-repository.ts';
import {
  normalizeRecipientNumber,
  validateRecipientNumber,
  type AppSettings,
} from '../features/settings/domain/settings.ts';
import { bestFolderMatch } from '../features/tasks/domain/folder-matcher.ts';
import { findTask, relativePath, sentName, type TaskCatalog, type TaskFile } from '../features/tasks/domain/tasks.ts';
import { browserSteps, refreshEverything } from './refresh.ts';

export const settingsRepo = new SettingsRepository(browserStore);
export const historyRepo = new HistoryRepository(browserStore);
export const content = new ContentRepository();
const liveSchedule = new LiveScheduleRepository({
  store: browserStore,
  notesFor: () => settingsRepo.current.instructorName,
});
export const sharing = new ShareService();

const now = () => new Date();

// ---------------------------------------------------------------- schedule

export interface MyGroupsView {
  readonly groups: MyGroups;
  readonly schedule: LoadedSchedule;
}

/** The newest schedule on this phone. */
export const getSchedule = async (): Promise<Result<LoadedSchedule>> =>
  newestSchedule(await content.loadSchedule(), liveSchedule.saved());

/** Reads the current schedule from the sheet. */
export const refreshSchedule = (): Promise<Result<LoadedSchedule>> => liveSchedule.refresh();

export async function getMyGroups(): Promise<Result<MyGroupsView>> {
  const schedule = await getSchedule();
  if (!schedule.ok) return schedule;
  const history = historyRepo.getAll();
  const groups = buildMyGroups(
    schedule.value.data,
    settingsRepo.current.instructorName,
    history.ok ? history.value : [],
    now(),
  );
  return groups.ok ? ok({ groups: groups.value, schedule: schedule.value }) : groups;
}

export async function getGroup(key: string): Promise<Result<Group>> {
  const schedule = await getSchedule();
  if (!schedule.ok) return schedule;
  const group = findGroup(schedule.value.data, settingsRepo.current.instructorName, key);
  return group === null ? err('validation', 'This group is no longer in your schedule.') : ok(group);
}

/** The note on the group's cell, read from the sheet now. */
export async function getSessionNote(group: Group): Promise<Result<SessionNote>> {
  const current = await liveSchedule.refresh();
  return sessionNote(current, liveSchedule.saved(), settingsRepo.current.instructorName, groupKey(group));
}

export async function getInstructors(): Promise<Result<readonly string[]>> {
  const schedule = await getSchedule();
  return schedule.ok ? ok(schedule.value.instructors) : schedule;
}

/** Gets the newest app, tasks and schedule; reload the page when it succeeds. */
export const refreshApp = (): Promise<Result<string>> => refreshEverything({ ...browserSteps, refreshSchedule });

// ------------------------------------------------------------------- tasks

export interface TaskPickerData {
  readonly catalog: TaskCatalog;
  /** Index of the course folder that best matches the group, if any. */
  readonly suggestedCourse: number | null;
  /** Relative path → last send date, for this group. */
  readonly sent: ReadonlyMap<string, Date>;
}

export async function getTaskPicker(group: Group): Promise<Result<TaskPickerData>> {
  const tasks = await content.loadTasks();
  if (!tasks.ok) return tasks;
  const catalog = tasks.value.data;
  const history = historyRepo.getAll();
  return ok({
    catalog,
    suggestedCourse: bestFolderMatch(group.course, catalog.courses.map((c) => c.name)),
    sent: sentFilesForGroup(history.ok ? history.value : [], groupKey(group)),
  });
}

export async function getTask(path: string): Promise<Result<TaskFile>> {
  const tasks = await content.loadTasks();
  if (!tasks.ok) return tasks;
  const task = findTask(tasks.value.data, path);
  return task === null ? err('content', 'This task file is no longer published.') : ok(task);
}

// ----------------------------------------------------------------- sending

export const buildCaption = (group: Group, task: TaskFile): string =>
  renderCaption(settingsRepo.current.captionTemplate, captionValues(group, task, now()));

export const previewCaption = (template: string): string => renderCaption(template, sampleCaptionValues);

export function recordSent(group: Group, task: TaskFile, caption: string): Result<HistoryEntry> {
  return historyRepo.add({
    groupKey: groupKey(group),
    course: group.course,
    level: task.level,
    sessionFile: sentName(task.session),
    relativePath: relativePath(task),
    caption,
    sentAt: now(),
  });
}

// ---------------------------------------------------------------- settings

export const settings = (): AppSettings => settingsRepo.current;

export function setRecipientNumber(input: string): Result<AppSettings> {
  const normalized = normalizeRecipientNumber(input);
  const error = validateRecipientNumber(normalized);
  return error === null ? settingsRepo.update({ recipientNumber: normalized }) : err('validation', error);
}

export const recipientNumberError = (input: string): string | null =>
  validateRecipientNumber(normalizeRecipientNumber(input));

export const updateSettings = (patch: Partial<AppSettings>): Result<AppSettings> => settingsRepo.update(patch);

// ----------------------------------------------------------------- history

export const getHistory = () => historyRepo.getAll();
export const deleteHistoryEntry = (id: number) => historyRepo.delete(id);
export const restoreHistoryEntry = (entry: HistoryEntry) => historyRepo.restore(entry);

export function historyCsvFile(): Result<File> {
  const all = historyRepo.getAll();
  if (!all.ok) return all;
  const date = now().toISOString().slice(0, 10);
  return ok(new File([buildHistoryCsv(all.value)], `task-history-${date}.csv`, { type: 'text/csv' }));
}
