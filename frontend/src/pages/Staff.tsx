import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, KeyRound, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import { DEPARTMENT_LABELS, DEPARTMENT_OPTIONS, type Department, type Role, type User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const ROLE_LABELS: Record<string, string> = {
  staff: "Satış Personeli",
  admin: "Yönetici (Admin)",
};

export default function Staff() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [branchNo, setBranchNo] = useState("");
  const [department, setDepartment] = useState<Department | "">("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const { data: users, isError } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => apiGet<User[]>("/auth/users"),
    enabled: Boolean(isAdmin),
  });

  const { data: pendingUsers } = useQuery<User[]>({
    queryKey: ["pending-users"],
    queryFn: () => apiGet<User[]>("/auth/pending-users"),
    enabled: Boolean(isAdmin),
  });

  const create = useMutation({
    mutationFn: (vars: {
      name: string;
      password: string;
      role: Role;
      branch_no?: string;
      department?: Department;
    }) => apiPost<User>("/auth/users", vars),
    onSuccess: (user) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(`${user.name} eklendi`);
      setName("");
      setBranchNo("");
      setDepartment("");
      setPassword("");
      setRole("staff");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Kullanıcı eklenemedi")),
  });

  const approve = useMutation({
    mutationFn: (id: string) => apiPost<User>(`/auth/users/${id}/approve`),
    onSuccess: (user) => {
      qc.invalidateQueries({ queryKey: ["pending-users"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(`${user.name} onaylandı`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Onaylanamadı")),
  });

  const reject = useMutation({
    mutationFn: (id: string) => apiPost<User>(`/auth/users/${id}/reject`),
    onSuccess: (user) => {
      qc.invalidateQueries({ queryKey: ["pending-users"] });
      toast.success(`${user.name} reddedildi`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Reddedilemedi")),
  });

  const reset = useMutation({
    mutationFn: (vars: { id: string; password: string }) =>
      apiPost<User>(`/auth/users/${vars.id}/password`, { password: vars.password }),
    onSuccess: () => {
      toast.success("Şifre güncellendi, kullanıcının oturumları kapatıldı");
      setResetTarget(null);
      setNewPassword("");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Şifre güncellenemedi")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<{ ok: boolean }>(`/auth/users/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success("Kullanıcı silindi");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Kullanıcı silinemedi")),
  });

  return (
    <AppLayout
      title="Personel Yönetimi"
      subtitle="Satış personeli hesabı açın, şifre verin veya erişimi kapatın."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="staff-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.5fr]">
          <Card className="p-6" data-testid="staff-create-card">
            <p className="overline">Yeni Hesap</p>
            <form
              className="mt-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate({
                  name,
                  password,
                  role,
                  branch_no: role === "staff" ? branchNo : undefined,
                  department: role === "staff" && department ? department : undefined,
                });
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="new-name">Ad Soyad</Label>
                <Input
                  id="new-name"
                  required
                  placeholder="Örn. Fatma Şahin"
                  data-testid="staff-name-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              {role === "staff" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="new-branch">Şube No</Label>
                    <Input
                      id="new-branch"
                      required
                      placeholder="Örn. 4"
                      data-testid="staff-branch-input"
                      value={branchNo}
                      onChange={(e) => setBranchNo(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-department">Departman</Label>
                    <Select
                      value={department}
                      onValueChange={(v: string) => setDepartment(v as Department)}
                    >
                      <SelectTrigger id="new-department" data-testid="staff-department-select">
                        <SelectValue placeholder="Seçin" />
                      </SelectTrigger>
                      <SelectContent>
                        {DEPARTMENT_OPTIONS.map((d) => (
                          <SelectItem key={d.value} value={d.value}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="new-password">Şifre (en az 6 karakter)</Label>
                <Input
                  id="new-password"
                  required
                  minLength={6}
                  placeholder="Personele ileteceğiniz şifre"
                  data-testid="staff-password-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-role">Rol</Label>
                <Select value={role} onValueChange={(v: string) => setRole(v as Role)}>
                  <SelectTrigger id="new-role" data-testid="staff-role-select">
                    <SelectValue>{(v) => ROLE_LABELS[v as string]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="staff">Satış Personeli</SelectItem>
                    <SelectItem value="admin">Yönetici (Admin)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Personel maliyet ve kâr marjını göremez.
                </p>
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={create.isPending}
                data-testid="staff-create-submit-btn"
              >
                <UserPlus className="size-4" />
                {create.isPending ? "Ekleniyor…" : "Hesabı Oluştur"}
              </Button>
            </form>
          </Card>

          <div className="space-y-6">
            {(pendingUsers ?? []).length > 0 && (
              <Card className="p-0 overflow-hidden border-amber-200" data-testid="staff-pending-card">
                <div className="border-b border-amber-200 bg-amber-50 px-5 py-4">
                  <h2 className="font-heading text-lg font-bold text-amber-900">
                    Onay Bekleyen Kayıtlar
                  </h2>
                  <p className="text-xs text-amber-700">
                    {pendingUsers?.length ?? 0} yeni başvuru
                  </p>
                </div>
                <Table data-testid="staff-pending-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ad Soyad</TableHead>
                      <TableHead>Şube No</TableHead>
                      <TableHead>Departman</TableHead>
                      <TableHead className="text-right">İşlem</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(pendingUsers ?? []).map((u) => (
                      <TableRow key={u.id} data-testid={`pending-row-${u.id}`}>
                        <TableCell className="font-medium">{u.name}</TableCell>
                        <TableCell>{u.branch_no}</TableCell>
                        <TableCell>{u.department ? DEPARTMENT_LABELS[u.department] : "—"}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              data-testid={`pending-approve-btn-${u.id}`}
                              disabled={approve.isPending}
                              onClick={() => approve.mutate(u.id)}
                            >
                              <Check className="size-4" />
                              Onayla
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              data-testid={`pending-reject-btn-${u.id}`}
                              disabled={reject.isPending}
                              onClick={() => reject.mutate(u.id)}
                            >
                              <X className="size-4" />
                              Reddet
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}

            <Card className="p-0 overflow-hidden" data-testid="staff-list-card">
              <div className="border-b border-border px-5 py-4">
                <h2 className="font-heading text-lg font-bold">Kayıtlı Kullanıcılar</h2>
                <p className="text-xs text-muted-foreground">{users?.length ?? 0} hesap</p>
              </div>
              {(users ?? []).length === 0 ? (
                <p className="px-5 py-12 text-center text-sm text-muted-foreground" data-testid="staff-list-empty">
                  {isError ? "Kullanıcılar yüklenemedi." : "Kayıtlı kullanıcı yok."}
                </p>
              ) : (
                <Table data-testid="staff-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ad Soyad</TableHead>
                      <TableHead>Şube No</TableHead>
                      <TableHead>Departman</TableHead>
                      <TableHead>Rol</TableHead>
                      <TableHead className="text-right">İşlem</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(users ?? []).map((u) => (
                      <TableRow key={u.id} className="hover:bg-muted/60" data-testid={`staff-row-${u.id}`}>
                        <TableCell className="font-medium">{u.name}</TableCell>
                        <TableCell>{u.branch_no ?? "—"}</TableCell>
                        <TableCell>
                          {u.department ? DEPARTMENT_LABELS[u.department] : "—"}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              u.role === "admin"
                                ? "border-sky-200 bg-sky-50 text-sky-800"
                                : "border-border bg-muted text-muted-foreground"
                            }`}
                          >
                            {ROLE_LABELS[u.role]}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              data-testid={`staff-reset-password-btn-${u.id}`}
                              onClick={() => {
                                setResetTarget(u);
                                setNewPassword("");
                              }}
                            >
                              <KeyRound className="size-4" />
                              Şifre
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={u.id === me?.id || remove.isPending}
                              data-testid={`staff-delete-btn-${u.id}`}
                              onClick={() => remove.mutate(u.id)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}

      <Dialog open={resetTarget !== null} onOpenChange={(open) => !open && setResetTarget(null)}>
        <DialogContent className="sm:max-w-[400px]" data-testid="staff-password-dialog">
          <DialogHeader>
            <DialogTitle>Şifre Belirle</DialogTitle>
            <DialogDescription>
              {resetTarget?.name} · Şube {resetTarget?.branch_no ?? "—"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reset-pw">Yeni Şifre</Label>
            <Input
              id="reset-pw"
              minLength={6}
              placeholder="En az 6 karakter"
              data-testid="staff-new-password-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Kaydedildiğinde kullanıcının açık oturumları kapatılır.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)} data-testid="staff-password-cancel-btn">
              Vazgeç
            </Button>
            <Button
              disabled={reset.isPending || newPassword.length < 6}
              data-testid="staff-password-save-btn"
              onClick={() =>
                resetTarget && reset.mutate({ id: resetTarget.id, password: newPassword })
              }
            >
              {reset.isPending ? "Kaydediliyor…" : "Şifreyi Kaydet"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
