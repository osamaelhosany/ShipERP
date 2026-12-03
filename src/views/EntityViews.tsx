import React, { useState } from 'react';
import { ShipERPDatabase, User, Employee, EmployeeDoc, MasterGenericItem } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso, PORTS_LIST, VESSELS_LIST, IMDG_CLASSES } from '../services/db';
import { calculateKpiBonus, toMinor, fromMinor } from '../utils/calculations';
import { 
  Users, Building, Briefcase, Database, Plus, 
  AlertTriangle, CheckCircle2, Award, Clock, Phone, Mail, FileText
} from 'lucide-react';

interface EntityViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

/* ----------------------------------------------------
   1. CLIENTS DIRECTORY VIEW
---------------------------------------------------- */
export const ClientsView: React.FC<EntityViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [taxNo, setTaxNo] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('50000.00');

  const clients = db.m.customers || [];

  const handleAddClient = (e: React.FormEvent) => {
    e.preventDefault();
    const newClient: MasterGenericItem = {
      id: uid(),
      name: name.trim(),
      tax_no: taxNo.trim() || 'EG-TAX-REG',
      email: email.trim(),
      phone: phone.trim(),
      credit_limit: fromMinor(toMinor(creditLimit)),
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextClients = [newClient, ...clients];
    logAudit(db, 'clients.added', `${newClient.name}`, user.email);
    onSaveDb({
      ...db,
      m: {
        ...db.m,
        customers: nextClients,
      },
    });
    if (onNotify) onNotify(`Client ${newClient.name} added to directory!`);
    setName('');
    setTaxNo('');
    setEmail('');
    setPhone('');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAddClient} className="card grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Company Name
          <input
            type="text"
            placeholder="e.g. Nile Valley Exports Ltd"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Tax ID / Commercial Reg
          <input
            type="text"
            placeholder="e.g. 291-482-192"
            value={taxNo}
            onChange={e => setTaxNo(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Email
          <input
            type="email"
            placeholder="ops@client.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Phone
          <input
            type="text"
            placeholder="+20 ..."
            value={phone}
            onChange={e => setPhone(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <div>
          <button type="submit" className="b w-full py-2 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Add Client
          </button>
        </div>
      </form>

      <div className="card">
        <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
          <Users className="w-5 h-5 text-[var(--ac)]" /> Commercial Clients Directory
        </h3>
        <div className="tw">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th>Company Name</th>
                <th>Tax ID</th>
                <th>Email</th>
                <th>Phone</th>
                <th className="text-right">Credit Limit</th>
                <th className="text-right">Total Bookings</th>
              </tr>
            </thead>
            <tbody>
              {clients.map(c => {
                const bks = db.bookings.filter(b => b.customer.toLowerCase() === c.name.toLowerCase());
                return (
                  <tr key={c.id}>
                    <td className="font-semibold text-[var(--ink)]">{c.name}</td>
                    <td className="font-mono text-xs">{c.tax_no || '—'}</td>
                    <td>{c.email || '—'}</td>
                    <td>{c.phone || '—'}</td>
                    <td className="text-right font-mono font-bold">
                      ${c.credit_limit || '50,000.00'}
                    </td>
                    <td className="text-right font-bold text-[var(--ac)]">{bks.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   2. VENDORS DIRECTORY VIEW
---------------------------------------------------- */
export const VendorsView: React.FC<EntityViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [type, setType] = useState('Stevedoring / tug / pilot');
  const [taxNo, setTaxNo] = useState('');

  const vendors = db.m.vendors || [];

  const handleAddVendor = (e: React.FormEvent) => {
    e.preventDefault();
    const newVendor: MasterGenericItem = {
      id: uid(),
      name: name.trim(),
      type,
      tax_no: taxNo.trim() || 'VND-TAX-EG',
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextVendors = [newVendor, ...vendors];
    logAudit(db, 'vendors.added', `${newVendor.name} (${newVendor.type})`, user.email);
    onSaveDb({
      ...db,
      m: {
        ...db.m,
        vendors: nextVendors,
      },
    });
    if (onNotify) onNotify(`Vendor ${newVendor.name} added!`);
    setName('');
    setTaxNo('');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAddVendor} className="card grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Vendor Name
          <input
            type="text"
            placeholder="e.g. Alexandria Port Authority"
            value={name}
            onChange={e => setName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Service Category
          <select
            value={type}
            onChange={e => setType(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          >
            <option>Stevedoring / tug / pilot</option>
            <option>Terminal / port</option>
            <option>Trucking / haulage</option>
            <option>Storage / depot / CFS</option>
            <option>Equipment / container lessor</option>
            <option>Bunker supplier</option>
            <option>Customs broker</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Tax ID
          <input
            type="text"
            value={taxNo}
            onChange={e => setTaxNo(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <div>
          <button type="submit" className="b w-full py-2 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        </div>
      </form>

      <div className="card">
        <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
          <Building className="w-5 h-5 text-[var(--ac)]" /> Maritime Vendors Directory
        </h3>
        <div className="tw">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th>Vendor Name</th>
                <th>Category</th>
                <th>Tax ID</th>
                <th>Incurred Direct Costs</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map(v => {
                const costs = (db.costs || []).filter(c => c.vendor.toLowerCase().includes(v.name.toLowerCase()));
                const totalMinor = costs.reduce((s, c) => s + toMinor(c.amount), 0);
                return (
                  <tr key={v.id}>
                    <td className="font-semibold text-[var(--ink)]">{v.name}</td>
                    <td><span className="tag">{v.type}</span></td>
                    <td className="font-mono text-xs">{v.tax_no || '—'}</td>
                    <td className="font-mono font-bold text-[var(--rd)]">${fromMinor(totalMinor)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   3. HR DIRECTORY & KPI BONUS VIEW
---------------------------------------------------- */
export const HrView: React.FC<EntityViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [empName, setEmpName] = useState('');
  const [title, setTitle] = useState('Operations Specialist');
  const [dept, setDept] = useState('Operations');
  const [salary, setSalary] = useState('18000.00');
  const [docType, setDocType] = useState('Port Security ID');
  const [docExpiry, setDocExpiry] = useState(new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10));

  const emps = db.emps || [];
  const empdocs = db.empdocs || [];
  const branches = user.role === 'admin'
    ? db.branches.filter(b => b.active)
    : db.branches.filter(b => b.active && user.branches.includes(b.id));

  const branchCode = getBranchCode(db, selectedBranch === 'all' ? branches[0]?.id : selectedBranch);

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    const assignedNo = seq(db, 'EMP', branchCode);
    const empId = uid();

    const newEmp: Employee = {
      id: empId,
      no: assignedNo,
      name: empName.trim(),
      title,
      dept,
      hire_date: new Date().toISOString().slice(0, 10),
      salary: fromMinor(toMinor(salary)),
      currency: 'EGP',
      branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };

    const newDoc: EmployeeDoc = {
      id: uid(),
      emp_id: empId,
      type: 'pass',
      title: docType,
      expiry: docExpiry,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextEmps = [newEmp, ...emps];
    const nextDocs = [newDoc, ...empdocs];

    logAudit(db, 'hr.employee_added', `${newEmp.name} (${newEmp.title})`, user.email);
    onSaveDb({ ...db, emps: nextEmps, empdocs: nextDocs });
    if (onNotify) onNotify(`Employee ${newEmp.name} registered with ID ${assignedNo}!`);
    setEmpName('');
  };

  const now = new Date();

  return (
    <div className="space-y-6">
      <form onSubmit={handleAddEmployee} className="card grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Employee Full Name
          <input
            type="text"
            placeholder="e.g. Ahmed Mahmoud"
            value={empName}
            onChange={e => setEmpName(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Department
          <select
            value={dept}
            onChange={e => setDept(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          >
            <option>Operations</option>
            <option>Finance & Accounting</option>
            <option>Documentation & Customs</option>
            <option>Commercial Sales</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Job Title
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            required
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Monthly Salary (EGP)
          <input
            type="number"
            step="500"
            value={salary}
            onChange={e => setSalary(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Document Title
          <input
            type="text"
            value={docType}
            onChange={e => setDocType(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Document Expiry Date
          <input
            type="date"
            value={docExpiry}
            onChange={e => setDocExpiry(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
          />
        </label>
        <div className="sm:col-span-2">
          <button type="submit" className="b w-full py-2 text-sm flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Onboard Employee
          </button>
        </div>
      </form>

      <div className="card space-y-4">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
          <Briefcase className="w-5 h-5 text-[var(--ac)]" /> Employee Roster, Document Expiry Tracking & KPI Bonuses
        </h3>
        <div className="tw">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th>Emp No.</th>
                <th>Employee Name</th>
                <th>Title / Dept</th>
                <th>Monitored Document</th>
                <th>Document Expiry</th>
                <th className="text-right">Base Salary</th>
                <th className="text-right">KPI Performance Bonus</th>
              </tr>
            </thead>
            <tbody>
              {emps.map(emp => {
                const doc = empdocs.find(d => d.emp_id === emp.id);
                let isExpiringSoon = false;
                let daysLeft = 999;
                if (doc?.expiry) {
                  daysLeft = Math.ceil((new Date(doc.expiry).getTime() - now.getTime()) / 86400000);
                  isExpiringSoon = daysLeft <= 30;
                }

                // Calculate KPI bonus (e.g. 42 done out of 45 bookings target)
                const bonusRateMinor = toMinor('250.00'); // 250 EGP per transaction
                const kpi = calculateKpiBonus(38, 40, bonusRateMinor, 85, 30);

                return (
                  <tr key={emp.id}>
                    <td className="font-mono font-bold text-[var(--ac)]">{emp.no}</td>
                    <td className="font-semibold text-[var(--ink)]">{emp.name}</td>
                    <td>
                      <div>{emp.title || 'Specialist'}</div>
                      <div className="text-[10px] text-[var(--mut)]">{emp.dept}</div>
                    </td>
                    <td>{doc ? doc.title : '—'}</td>
                    <td>
                      {doc?.expiry ? (
                        <div>
                          <span>{doc.expiry}</span>
                          {isExpiringSoon && (
                            <span className="block text-[10px] text-[var(--rd)] font-bold flex items-center gap-0.5 mt-0.5">
                              <AlertTriangle className="w-3 h-3 inline" /> Expires in {daysLeft}d
                            </span>
                          )}
                        </div>
                      ) : '—'}
                    </td>
                    <td className="text-right font-mono">
                      {emp.currency} {emp.salary}
                    </td>
                    <td className="text-right font-mono font-bold text-[var(--ok)]">
                      {kpi.qualified ? `+EGP ${fromMinor(kpi.bonus)}` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   4. MASTERS CATEGORIES VIEW
---------------------------------------------------- */
export const MastersView: React.FC<EntityViewProps> = () => {
  const [activeTab, setActiveTab] = useState<'ports' | 'vessels' | 'dg'>('ports');

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('ports')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'ports' ? 'bg-[var(--ac)] text-white' : 'bg-[var(--sf)]'
          }`}
        >
          Ports & Terminals
        </button>
        <button
          onClick={() => setActiveTab('vessels')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'vessels' ? 'bg-[var(--ac)] text-white' : 'bg-[var(--sf)]'
          }`}
        >
          Fleet Vessels
        </button>
        <button
          onClick={() => setActiveTab('dg')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'dg' ? 'bg-[var(--ac)] text-white' : 'bg-[var(--sf)]'
          }`}
        >
          IMDG Dangerous Goods Classes
        </button>
      </div>

      {activeTab === 'ports' && (
        <div className="card">
          <h3 className="text-base font-bold mb-3 text-[var(--ink)]">Port UN/LOCODE Directory</h3>
          <div className="tw">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>UN/LOCODE</th>
                  <th>Port Name</th>
                </tr>
              </thead>
              <tbody>
                {PORTS_LIST.map(p => (
                  <tr key={p}>
                    <td className="font-mono font-bold text-[var(--ac)]">{p.slice(0, 5)}</td>
                    <td className="font-semibold">{p.slice(6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'vessels' && (
        <div className="card">
          <h3 className="text-base font-bold mb-3 text-[var(--ink)]">Commercial Fleet Registry</h3>
          <div className="tw">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>Vessel Name</th>
                  <th>Flag State</th>
                </tr>
              </thead>
              <tbody>
                {VESSELS_LIST.map(v => (
                  <tr key={v}>
                    <td className="font-semibold text-[var(--ink)]">{v}</td>
                    <td><span className="tag">EG - Egypt</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'dg' && (
        <div className="card">
          <h3 className="text-base font-bold mb-3 text-[var(--ink)]">IMO Dangerous Goods Matrix</h3>
          <div className="tw">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>Class / Code</th>
                  <th>Hazard Description</th>
                </tr>
              </thead>
              <tbody>
                {IMDG_CLASSES.map(dg => (
                  <tr key={dg}>
                    <td className="font-mono font-bold text-[var(--rd)]">{dg.split(' ')[0]}</td>
                    <td className="font-semibold">{dg.slice(dg.indexOf(' ') + 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
