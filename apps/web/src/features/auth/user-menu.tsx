import { LogOut } from "lucide-react";
import { Avatar } from "../../components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Tooltip } from "../../components/ui/tooltip";
import { errorMessage } from "../../lib/api-client";
import { themeOptions } from "../../theme/theme-options";
import { useTheme } from "../../theme/theme-context";
import { parseThemePreference } from "../../theme/theme";
import { useSessionUser, useSignOut } from "./use-session";

/** Avatar of the top bar with the account menu: theme choice and sign-out. */
export function UserMenu() {
  const user = useSessionUser();
  const { preference, setPreference } = useTheme();
  const signOut = useSignOut();

  return (
    <DropdownMenu>
      <Tooltip label="Compte">
        <DropdownMenuTrigger
          aria-label={`Compte de ${user.name}`}
          className="flex-none cursor-pointer rounded-full"
        >
          <Avatar user={user} />
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="end" aria-label="Compte" className="min-w-[240px]">
        <div className="flex flex-col gap-0.5 px-2.5 pt-2 pb-2.5">
          <span className="truncate text-[13.5px] font-semibold">{user.name}</span>
          <span className="truncate text-xs text-muted">{user.email}</span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Thème</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(value) => {
            setPreference(parseThemePreference(value));
          }}
        >
          {themeOptions.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon aria-hidden="true" />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOut.isPending}
          onSelect={(event) => {
            // Stay open while signing out, to show progress or the error.
            event.preventDefault();
            signOut.mutate();
          }}
        >
          <LogOut aria-hidden="true" />
          {signOut.isPending ? "Déconnexion…" : "Se déconnecter"}
        </DropdownMenuItem>
        {signOut.isError ? (
          <p role="alert" className="max-w-[240px] px-2.5 pt-1 pb-2 text-xs text-danger">
            {errorMessage(signOut.error)}
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
