import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "@/lib/api";
import type { User } from "@/lib/types";

export const ME_KEY = ["auth", "me"] as const;

export function useMe() {
  return useQuery<User | null>({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await apiGet<User>("/auth/me");
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 30_000,
  });
}

export function useSession() {
  const qc = useQueryClient();

  const beginSession = async (user: User) => {
    qc.clear();
    qc.setQueryData(ME_KEY, user);
  };

  const endSession = async () => {
    try {
      await apiPost("/auth/logout");
    } catch {
      /* oturum zaten kapalı olabilir */
    }
    qc.clear();
    qc.setQueryData(ME_KEY, null);
  };

  return { beginSession, endSession };
}
