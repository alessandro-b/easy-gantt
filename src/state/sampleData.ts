import type { AppState } from "../types";
import { todayISO, addDays, startOfWeek } from "../utils/dates";

export function createSampleState(): AppState {
  const start = startOfWeek(todayISO(), 1);
  const projectStart = addDays(start, -7);

  return {
    clients: [
      { id: "c1", name: "Acme Corp" },
      { id: "c2", name: "Globex" },
    ],
    projects: [
      { id: "p1", clientId: "c1", name: "Website Redesign", status: "active", priority: 1, color: "#4f8cff" },
      { id: "p2", clientId: "c1", name: "Mobile App", status: "active", priority: 2, color: "#22b573" },
      { id: "p3", clientId: "c2", name: "ERP Integration", status: "active", priority: 1, color: "#e36b3a" },
    ],
    people: [
      { id: "u1", name: "Anna Bianchi", initials: "ABI", role: "PM", color: "#4f8cff", weeklyCapacityDays: 5, offDays: [] },
      { id: "u2", name: "Giulia Pini", initials: "GPI", role: "Dev", color: "#22b573", weeklyCapacityDays: 5, offDays: [] },
      { id: "u3", name: "Marco Rossi", initials: "MRO", role: "Designer", color: "#e36b3a", weeklyCapacityDays: 4, offDays: [] },
    ],
    tasks: [
      {
        id: "t1", projectId: "p1", parentId: null, order: 0,
        name: "Discovery", startDate: projectStart, durationDays: 5,
        effortPct: 100, assigneeIds: ["u1"], dependencies: [],
        autoSchedule: false, status: "in_progress", progressPct: 60, isMilestone: false,
      },
      {
        id: "t2", projectId: "p1", parentId: "t1", order: 0,
        name: "Stakeholder interviews", startDate: projectStart, durationDays: 3,
        effortPct: 75, assigneeIds: ["u1"], dependencies: [],
        autoSchedule: false, status: "in_progress", progressPct: 80, isMilestone: false,
      },
      {
        id: "t3", projectId: "p1", parentId: "t1", order: 1,
        name: "Requirements doc", startDate: projectStart, durationDays: 2,
        effortPct: 100, assigneeIds: ["u1"], dependencies: [{ predecessorWbs: "1.1", type: "FS", lagDays: 0 }],
        autoSchedule: true, status: "not_started", progressPct: 0, isMilestone: false,
      },
      {
        id: "t4", projectId: "p1", parentId: null, order: 1,
        name: "Design", startDate: projectStart, durationDays: 10,
        effortPct: 100, assigneeIds: ["u3"], dependencies: [{ predecessorWbs: "1", type: "FS", lagDays: 0 }],
        autoSchedule: true, status: "not_started", progressPct: 0, isMilestone: false,
      },
      {
        id: "t5", projectId: "p1", parentId: null, order: 2,
        name: "Implementation", startDate: projectStart, durationDays: 15,
        effortPct: 80, assigneeIds: ["u2"], dependencies: [{ predecessorWbs: "2", type: "FS", lagDays: 0 }],
        autoSchedule: true, status: "not_started", progressPct: 0, isMilestone: false,
      },
      {
        id: "t6", projectId: "p1", parentId: null, order: 3,
        name: "Launch", startDate: projectStart, durationDays: 0,
        effortPct: 0, assigneeIds: ["u1"], dependencies: [{ predecessorWbs: "3", type: "FS", lagDays: 2 }],
        autoSchedule: true, status: "not_started", progressPct: 0, isMilestone: true,
      },
      {
        id: "t7", projectId: "p3", parentId: null, order: 0,
        name: "Kickoff", startDate: projectStart, durationDays: 2,
        effortPct: 50, assigneeIds: ["u1", "u2"], dependencies: [],
        autoSchedule: false, status: "not_started", progressPct: 0, isMilestone: false,
      },
      {
        id: "t8", projectId: "p3", parentId: null, order: 1,
        name: "API mapping", startDate: projectStart, durationDays: 8,
        effortPct: 100, assigneeIds: ["u2"], dependencies: [{ predecessorWbs: "1", type: "FS", lagDays: 0 }],
        autoSchedule: true, status: "not_started", progressPct: 0, isMilestone: false,
      },
    ],
    settings: {
      projectStartDate: projectStart,
      weeksVisible: 12,
      weekStart: 1,
      workingWeekdays: [true, true, true, true, true, false, false],
      holidays: [],
      overloadThresholdPct: 100,
      showCriticalPath: true,
      barColorBy: "project",
      workloadUnit: "days",
      hoursPerDay: 8,
    },
    comments: [],
    timeLogs: [],
    auditLog: [],
  };
}
