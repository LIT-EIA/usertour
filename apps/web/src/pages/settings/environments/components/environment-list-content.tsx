import { ListSkeleton } from '@/components/molecules/skeleton';
import { useEnvironmentListContext } from '@/contexts/environment-list-context';
import { Environment } from '@usertour/types';
import { CopyIcon, QuestionMarkCircledIcon } from '@radix-ui/react-icons';
import { Button } from '@usertour-packages/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@usertour-packages/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@usertour-packages/tooltip';
import { cn } from '@usertour/helpers';
import { useToast } from '@usertour-packages/use-toast';
import { formatDate as format } from '@/utils/common';
import { useCallback, useState } from 'react';
import { useCopyToClipboard } from 'react-use';
import { useTranslation } from 'react-i18next';
import { EnvironmentListAction } from './environment-list-action';
import { TooltipIconButton } from '@usertour-packages/shared-components';

interface EnvironmentListContentTableRowProps {
  environment: Environment;
}
const EnvironmentListContentTableRow = (props: EnvironmentListContentTableRowProps) => {
  const { environment } = props;
  const [_, copyToClipboard] = useCopyToClipboard();
  const [isShowCopy, setIsShowCopy] = useState<boolean>(false);
  const { toast } = useToast();
  const { t } = useTranslation();

  const handleCopy = useCallback(() => {
    copyToClipboard(environment.token);
    toast({
      title: t('settings.environments.tokenCopiedToast', { token: environment.token }),
    });
  }, [environment.token, t]);

  return (
    <TableRow className="cursor-pointer">
      <TableCell>
        <div className="flex flex-col">
          <span>{environment.name}</span>
          <span className="text-xs text-muted-foreground">
            {t('settings.environments.allowedUrls.summary', {
              count: environment.allowedUrls?.length ?? 0,
            })}
          </span>
        </div>
      </TableCell>
      <TableCell onMouseEnter={() => setIsShowCopy(true)} onMouseLeave={() => setIsShowCopy(false)}>
        <div className="flex flex-row items-center space-x-1">
          <span>{environment.token} </span>
          <Button
            title={t('common.copyToClipboard')}
            variant={'ghost'}
            size={'icon'}
            // opacity (not visibility) so the button stays keyboard-focusable and appears on focus
            className={cn(
              'w-6 h-6 rounded focus-visible:opacity-100',
              isShowCopy ? 'opacity-100' : 'opacity-0',
            )}
            onClick={handleCopy}
            aria-label={t('common.copyToClipboard')}
          >
            <CopyIcon className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </TableCell>
      <TableCell>{format(new Date(environment.createdAt), 'PPpp')}</TableCell>
      <TableCell>
        <EnvironmentListAction environment={environment} />
      </TableCell>
    </TableRow>
  );
};

export const EnvironmentListContent = () => {
  const { environmentList, loading, isRefetching } = useEnvironmentListContext();
  const { t } = useTranslation();

  if (loading || isRefetching) {
    return <ListSkeleton />;
  }
  return (
    <>
      <div className="rounded-md border-none">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('settings.environments.columns.name')}</TableHead>
              <TableHead>
                {t('settings.environments.columns.token')}
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <TooltipIconButton>
                        <QuestionMarkCircledIcon
                          className="inline ml-1 cursor-help"
                          aria-hidden="true"
                        />
                      </TooltipIconButton>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs bg-foreground text-background">
                      {t('settings.environments.tokenTooltip')}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </TableHead>
              <TableHead>{t('settings.environments.columns.createdAt')}</TableHead>
              <TableHead>
                <span className="sr-only">{t('common.actionsColumn')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {environmentList ? (
              environmentList?.map((environment: Environment) => (
                <EnvironmentListContentTableRow environment={environment} key={environment.id} />
              ))
            ) : (
              <TableRow>
                <TableCell className="h-24 text-center">{t('dataTable.noResults')}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
};

EnvironmentListContent.displayName = 'EnvironmentListContent';
