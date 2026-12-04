'use client';

import type { TeamMember } from '@usertour/types';
import { Button } from '@usertour-packages/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@usertour-packages/dialog';
import { SpinnerIcon } from '@usertour-packages/icons';
import { useUnlockTeamMemberMutation } from '@usertour-packages/shared-hooks';
import { getErrorMessage } from '@usertour/helpers';
import { useToast } from '@usertour-packages/use-toast';
import * as React from 'react';
import { useTranslation } from 'react-i18next';

interface MemberUnlockDialogProps {
  projectId: string;
  isOpen: boolean;
  data: TeamMember;
  onSuccess: () => void;
  onCancel: () => void;
}

/** Owner-only: clears a member's account lockout (soft, MFA or hard lock). */
export const MemberUnlockDialog = (props: MemberUnlockDialogProps) => {
  const { onSuccess, onCancel, isOpen, data, projectId } = props;
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const { toast } = useToast();
  const { t } = useTranslation();
  const { invoke } = useUnlockTeamMemberMutation();

  async function handleOnSubmit() {
    if (!data.userId) {
      return;
    }
    setIsLoading(true);
    try {
      if (await invoke(projectId, data.userId)) {
        toast({ variant: 'success', title: t('settings.team.unlock.success') });
        onSuccess();
      }
    } catch (error) {
      toast({
        variant: 'destructive',
        title: getErrorMessage(error) || t('settings.team.unlock.failure'),
      });
    }
    setIsLoading(false);
  }

  return (
    <Dialog open={isOpen} onOpenChange={(op) => !op && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('settings.team.unlock.title')}</DialogTitle>
        </DialogHeader>
        <DialogDescription
          // biome-ignore lint/security/noDangerouslySetInnerHtml: translated string; i18next escapes interpolated values by default
          dangerouslySetInnerHTML={{
            __html: t('settings.team.unlock.description', { email: data.email }),
          }}
        />
        <DialogFooter>
          <Button variant="outline" type="button" onClick={onCancel}>
            {t('settings.team.unlock.cancelButton')}
          </Button>
          <Button type="submit" disabled={isLoading} onClick={handleOnSubmit}>
            {isLoading && <SpinnerIcon className="mr-2 h-4 w-4 animate-spin" />}
            {t('settings.team.unlock.confirmButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

MemberUnlockDialog.displayName = 'MemberUnlockDialog';
