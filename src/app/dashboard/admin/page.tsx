"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Boxes, Users, AlertTriangle } from "lucide-react";
import { api, useUser } from "@/lib/client";
import { RoleBadge, Modal, Spinner, EmptyState, Toast, useToast } from "@/components/ui";
import { ROLES, ROLE_LABELS } from "@/lib/constants";

type Department = {
  id: string; name: string; status: string; headName: string | null; parentId: string | null;
  parent: { name: string } | null;
  _count: { employees: number; assets: number };
};
type Category = { id: string; name: string; _count: { assets: number } };
type Employee = {
  id: string; name: string; email: string; role: string; status: string;
  department: { id: string; name: string } | null;
};

export default function AdminPage() {
  const { user, loading } = useUser();
  const { toast, show } = useToast();
  const [tab, setTab] = useState<"departments" | "categories" | "employees">("departments");
  const [departments, setDepartments] = useState<Department[] | null>(null);
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [deptModal, setDeptModal] = useState(false);
  const [catModal, setCatModal] = useState(false);
  const [promote, setPromote] = useState<Employee | null>(null);

  const load = useCallback(() => {
    api<{ departments: Department[] }>("/api/org/departments").then((r) => r.ok && setDepartments(r.data.departments));
    api<{ categories: Category[] }>("/api/org/categories").then((r) => r.ok && setCategories(r.data.categories));
    api<{ employees: Employee[] }>("/api/org/employees").then((r) => r.ok && setEmployees(r.data.employees));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (!user || user.role !== "ADMIN") {
    return <div className="card"><EmptyState text="Organization setup is Admin-only." /></div>;
  }

  async function toggleDept(d: Department) {
    const r = await api(`/api/org/departments/${d.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: d.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }),
    });
    if (r.ok) { show("Department updated"); load(); }
  }

  const TABS = [
    { key: "departments" as const, label: "Departments", icon: Building2 },
    { key: "categories" as const, label: "Asset Categories", icon: Boxes },
    { key: "employees" as const, label: "Employee Directory", icon: Users },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Organization Setup</h1>

      <div className="flex gap-2">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? "btn-primary" : "btn-ghost"} onClick={() => setTab(t.key)}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === "departments" && (
        <div className="card overflow-x-auto p-0">
          <div className="flex justify-end p-3">
            <button className="btn-primary text-xs" onClick={() => setDeptModal(true)}>+ New department</button>
          </div>
          {!departments ? <Spinner /> : (
            <table className="w-full">
              <thead><tr>
                <th className="th">Name</th><th className="th">Head</th><th className="th">Parent</th>
                <th className="th">Employees</th><th className="th">Assets</th><th className="th">Status</th><th className="th" />
              </tr></thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td className="td font-medium">{d.name}</td>
                    <td className="td text-slate-400">{d.headName ?? "—"}</td>
                    <td className="td text-slate-400">{d.parent?.name ?? "—"}</td>
                    <td className="td">{d._count.employees}</td>
                    <td className="td">{d._count.assets}</td>
                    <td className="td">
                      <span className={`text-xs font-bold ${d.status === "ACTIVE" ? "text-success" : "text-slate-500"}`}>{d.status}</span>
                    </td>
                    <td className="td">
                      <button className="btn-ghost text-xs" onClick={() => toggleDept(d)}>
                        {d.status === "ACTIVE" ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "categories" && (
        <div>
          <div className="mb-3 flex justify-end">
            <button className="btn-primary text-xs" onClick={() => setCatModal(true)}>+ New category</button>
          </div>
          {!categories ? <Spinner /> : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map((c) => (
                <div key={c.id} className="card">
                  <Boxes size={20} className="mb-2 text-primary" />
                  <h3 className="font-semibold">{c.name}</h3>
                  <p className="text-sm text-slate-400">{c._count.assets} assets</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "employees" && (
        <div className="card overflow-x-auto p-0">
          {!employees ? <Spinner /> : (
            <table className="w-full">
              <thead><tr>
                <th className="th">Name</th><th className="th">Email</th><th className="th">Department</th>
                <th className="th">Role</th><th className="th">Status</th><th className="th" />
              </tr></thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="td font-medium">{e.name}</td>
                    <td className="td text-slate-400">{e.email}</td>
                    <td className="td text-slate-400">{e.department?.name ?? "—"}</td>
                    <td className="td"><RoleBadge role={e.role} /></td>
                    <td className="td">
                      <span className={`text-xs font-bold ${e.status === "ACTIVE" ? "text-success" : "text-slate-500"}`}>{e.status}</span>
                    </td>
                    <td className="td">
                      {e.id !== user.id && (
                        <button className="btn-ghost text-xs" onClick={() => setPromote(e)}>Promote</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <DeptModal
        open={deptModal}
        onClose={() => setDeptModal(false)}
        departments={departments ?? []}
        employees={employees ?? []}
        onDone={() => { setDeptModal(false); show("Department created"); load(); }}
      />
      <CatModal open={catModal} onClose={() => setCatModal(false)} onDone={() => { setCatModal(false); show("Category created"); load(); }} />
      <PromoteModal
        employee={promote}
        departments={departments ?? []}
        onClose={() => setPromote(null)}
        onDone={() => { setPromote(null); show("Role updated"); load(); }}
      />
      {toast && <Toast {...toast} />}
    </div>
  );
}

function DeptModal({ open, onClose, departments, employees, onDone }: {
  open: boolean; onClose: () => void; departments: Department[]; employees: Employee[]; onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [headId, setHeadId] = useState("");
  const [parentId, setParentId] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/org/departments", {
      method: "POST",
      body: JSON.stringify({ name, headId: headId || null, parentId: parentId || null }),
    });
    setBusy(false);
    if (r.ok) { setName(""); setHeadId(""); setParentId(""); onDone(); }
  }

  return (
    <Modal open={open} onClose={onClose} title="New department">
      <form onSubmit={submit} className="space-y-3">
        <div><label className="label">Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div><label className="label">Head</label>
          <select className="input" value={headId} onChange={(e) => setHeadId(e.target.value)}>
            <option value="">None</option>
            {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
          </select></div>
        <div><label className="label">Parent department</label>
          <select className="input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">None</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></div>
        <button className="btn-primary w-full justify-center" disabled={busy}>Create</button>
      </form>
    </Modal>
  );
}

function CatModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("/api/org/categories", { method: "POST", body: JSON.stringify({ name }) });
    setBusy(false);
    if (r.ok) { setName(""); onDone(); }
  }

  return (
    <Modal open={open} onClose={onClose} title="New asset category">
      <form onSubmit={submit} className="space-y-3">
        <div><label className="label">Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lab Equipment" required /></div>
        <button className="btn-primary w-full justify-center" disabled={busy}>Create</button>
      </form>
    </Modal>
  );
}

function PromoteModal({ employee, departments, onClose, onDone }: {
  employee: Employee | null; departments: Department[]; onClose: () => void; onDone: () => void;
}) {
  const [role, setRole] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (employee) { setRole(employee.role); setDepartmentId(employee.department?.id ?? ""); }
  }, [employee]);

  if (!employee) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api(`/api/org/employees/${employee!.id}`, {
      method: "PATCH",
      body: JSON.stringify({ role, departmentId: departmentId || null }),
    });
    setBusy(false);
    if (r.ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title={`Promote ${employee.name}`}>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          This grants elevated system access. Roles can only be changed by an Admin.
        </div>
        <div><label className="label">Role</label>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select></div>
        <div><label className="label">Department</label>
          <select className="input" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">None</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></div>
        <button className="btn-primary w-full justify-center" disabled={busy}>Apply</button>
      </form>
    </Modal>
  );
}
