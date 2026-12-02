import { Check, LogOut, Menu } from "lucide-react";
import { Avatar } from "../../components/avatar";
import { Sheet, SheetContent, SheetTrigger } from "../../components/ui/sheet";
import { errorMessage } from "../../lib/api-client";
import { cn } from "../../lib/cn";
import { useTheme } from "../../theme/theme-context";
import { themeOptions } from "../../theme/theme-options";
import { useSessionUser, useSignOut } from "./use-session";

const rowClass =
  "flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-left text-[15px] font-medium text-fg outline-none hover:bg-tint-2 focus-visible:bg-tint-2 disabled:opacity-45 [&_svg]:size-5 [&_svg]:text-muted";

/** "Plus" tab of the mobile TabBar: account, theme and sign-out in a Sheet. */
export function AccountSheet({ triggerClassName }: { triggerClassName?: string }) {
  const user = useSessionUser();
  const { preference, setPreference } = useTheme();
  const signOut = useSignOut();

  return (
    <Sheet>
      <SheetTrigger className={triggerClassName}>
        <Menu aria-hidden="true" className="size-[22px]" />
        Plus
      </SheetTrigger>
      <SheetContent title="Plus" hideTitle>
        <div className="flex items-center gap-3 px-2.5 pb-3">
          <Avatar user={user} className="size-11 text-sm" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-semibold">{user.name}</span>
            <span className="truncate text-xs text-muted">{user.email}</span>
          </div>
        </div>
        <div className="mx-1 my-1 h-px bg-glass-line" />
        <div role="radiogroup" aria-labelledby="theme-label" className="flex flex-col gap-px">
          <span
            id="theme-label"
            className="px-2.5 pt-2 pb-1 text-[11px] leading-[14px] font-semibold tracking-[.08em] text-muted uppercase"
          >
            Thème
          </span>
          {themeOptions.map(({ value, label, icon: Icon }) => {
            const checked = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => {
                  setPreference(value);
                }}
                className={cn(rowClass, checked && "font-semibold")}
              >
                <Icon aria-hidden="true" />
                {label}
                {checked ? (
                  <Check aria-hidden="true" className="ml-auto text-accent-text!" />
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="mx-1 my-1 h-px bg-glass-line" />
        <button
          type="button"
          disabled={signOut.isPending}
          onClick={() => {
            signOut.mutate();
          }}
          className={rowClass}
        >
          <LogOut aria-hidden="true" />
          {signOut.isPending ? "Déconnexion…" : "Se déconnecter"}
        </button>
        {signOut.isError ? (
          <p role="alert" className="px-2.5 pt-1 text-xs text-danger">
            {errorMessage(signOut.error)}
          </p>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
