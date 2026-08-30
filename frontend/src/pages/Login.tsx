import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck, TrendingUp, Users } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiPost } from "@/lib/api";
import { useMe, useSession } from "@/lib/session";
import { DEPARTMENT_OPTIONS, type Department, type User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const HIGHLIGHTS = [
  { icon: TrendingUp, text: "Tüm fiyat kodları tek ekranda" },
  { icon: Users, text: "Personel talebi → yönetici onayı tek akışta" },
  { icon: ShieldCheck, text: "Tek tuşla fiyat talebi ve onayı" },
];

export default function Login() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { beginSession } = useSession();
  const [accountType, setAccountType] = useState<"staff" | "admin">("staff");

  // personel alanları
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [branchNo, setBranchNo] = useState("");
  const [department, setDepartment] = useState<Department | "">("");

  // yönetici alanları
  const [adminName, setAdminName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  useEffect(() => {
    if (me) navigate("/", { replace: true });
  }, [me, navigate]);

  const login = useMutation({
    mutationFn: (vars: {
      name: string;
      password: string;
      branch_no?: string;
      department?: Department;
    }) => apiPost<User>("/auth/login", vars),
    onSuccess: async (user) => {
      await beginSession(user);
      toast.success(`Hoş geldiniz, ${user.name}`);
      navigate("/", { replace: true });
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Giriş yapılamadı")),
  });

  const register = useMutation({
    mutationFn: (vars: {
      name: string;
      password: string;
      branch_no: string;
      department: Department;
    }) => apiPost<User>("/auth/register", vars),
    onSuccess: () => {
      toast.success("Kaydınız alındı. Yöneticinizin onayından sonra giriş yapabilirsiniz.");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Kayıt oluşturulamadı")),
  });

  const staffFieldsValid = Boolean(name.trim() && password && branchNo.trim() && department);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.05fr_1fr]" data-testid="login-page">
      <div className="relative hidden lg:flex flex-col justify-between bg-[#090D16] px-14 py-14 text-slate-100">
        <div
          className="absolute inset-0 opacity-25 bg-cover bg-center"
          style={{
            backgroundImage:
              "url(https://images.unsplash.com/photo-1758518729685-f88df7890776?crop=entropy&cs=srgb&fm=jpg&w=1200&q=70)",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-tr from-[#090D16] via-[#090D16]/90 to-transparent" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-md bg-slate-800">
              <ShieldCheck className="size-5 text-sky-400" />
            </div>
            <span className="font-heading text-lg font-bold">İndirim Onay Merkezi</span>
          </div>
        </div>
        <div className="relative max-w-md">
          <p className="overline text-sky-400">Kurumsal Fiyat Yönetimi</p>
          <h2 className="mt-4 font-heading text-4xl font-bold leading-[1.1]">
            Her indirim talebi, marjınızı bilerek onaylanır.
          </h2>
          <ul className="mt-9 space-y-4">
            {HIGHLIGHTS.map((h) => (
              <li key={h.text} className="flex items-start gap-3 text-sm text-slate-300">
                <h.icon className="mt-0.5 size-4 shrink-0 text-sky-400" />
                {h.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">Yetkisiz erişim kayıt altına alınır.</p>
      </div>

      <div className="flex min-h-screen items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px] rise-in">
          <h1 className="font-heading text-3xl font-bold tracking-tight">Giriş Yap</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Hesap türünüzü seçip bilgilerinizi girin.
          </p>

          <Tabs
            className="mt-6"
            value={accountType}
            onValueChange={(v) => setAccountType(v as "staff" | "admin")}
          >
            <TabsList className="w-full">
              <TabsTrigger value="staff" className="flex-1" data-testid="tab-staff">
                Personel
              </TabsTrigger>
              <TabsTrigger value="admin" className="flex-1" data-testid="tab-admin">
                Yönetici
              </TabsTrigger>
            </TabsList>

            <TabsContent value="staff" className="mt-6">
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (department) {
                    login.mutate({ name, password, branch_no: branchNo, department });
                  }
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="staff-name">Ad Soyad</Label>
                  <Input
                    id="staff-name"
                    required
                    placeholder="Örn. Ayşe Demir"
                    data-testid="login-name-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="staff-password">Şifre</Label>
                  <Input
                    id="staff-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    data-testid="login-password-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="staff-branch">Şube No</Label>
                    <Input
                      id="staff-branch"
                      required
                      placeholder="Örn. 4"
                      data-testid="login-branch-input"
                      value={branchNo}
                      onChange={(e) => setBranchNo(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="staff-department">Departman</Label>
                    <Select
                      value={department}
                      onValueChange={(v: string) => setDepartment(v as Department)}
                    >
                      <SelectTrigger id="staff-department" data-testid="login-department-select">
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
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <Button
                    type="submit"
                    disabled={login.isPending || !staffFieldsValid}
                    data-testid="login-submit-button"
                  >
                    {login.isPending ? "Giriş yapılıyor…" : "Giriş Yap"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={register.isPending || !staffFieldsValid}
                    data-testid="register-submit-button"
                    onClick={() => {
                      if (department) {
                        register.mutate({ name, password, branch_no: branchNo, department });
                      }
                    }}
                  >
                    {register.isPending ? "Kaydediliyor…" : "Kayıt Ol"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  İlk kez giriş yapıyorsanız "Kayıt Ol"a basın; yöneticiniz onayladıktan sonra
                  aynı bilgilerle "Giriş Yap" ile içeri girebilirsiniz.
                </p>
              </form>
            </TabsContent>

            <TabsContent value="admin" className="mt-6">
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  login.mutate({ name: adminName, password: adminPassword });
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="admin-name">Ad Soyad</Label>
                  <Input
                    id="admin-name"
                    required
                    placeholder="Örn. Ahmet Yılmaz"
                    data-testid="login-admin-name-input"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="admin-password">Şifre</Label>
                  <Input
                    id="admin-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    data-testid="login-admin-password-input"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={login.isPending}
                  data-testid="login-admin-submit-button"
                >
                  {login.isPending ? "Giriş yapılıyor…" : "Oturum Aç"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
