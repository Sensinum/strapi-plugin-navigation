import { useState } from 'react';
import { useIntl } from 'react-intl';

import { getFetchClient, useNotification, useRBAC } from '@strapi/strapi/admin';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  Field,
  Flex,
  SingleSelect,
  SingleSelectOption,
  TextInput,
} from '@strapi/design-system';

import { getApiClient } from '../../../../api';
import { NavigationSchema } from '../../../../api/validators';
import { getTrad } from '../../../../translations';
import { useConfig } from '../../hooks';

type ReleaseActionsProps = {
  activeNavigation?: NavigationSchema;
  currentLocale?: string;
  structureHasChanged?: boolean;
  structureHasErrors?: boolean;
  canUpdate?: boolean;
};

export const ReleaseActions = ({
  activeNavigation,
  currentLocale,
  structureHasChanged,
  structureHasErrors,
  canUpdate,
}: ReleaseActionsProps) => {
  const { formatMessage } = useIntl();
  const { toggleNotification } = useNotification();
  const configQuery = useConfig();
  const fetch = getFetchClient();
  const apiClient = getApiClient(fetch);
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [releaseId, setReleaseId] = useState<string>();
  const [name, setName] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [timezone, setTimezone] = useState('');
  const [releaseCondition, setReleaseCondition] = useState<'' | 'all_or_nothing' | 'allow_partial'>(
    ''
  );

  const releasesOn = Boolean(
    configQuery.data?.contentReleases && configQuery.data?.contentReleasesAvailable
  );
  const permissions = useRBAC({
    read: [{ action: 'plugin::content-releases.read', subject: null }],
    create: [{ action: 'plugin::content-releases.create', subject: null }],
    createAction: [{ action: 'plugin::content-releases.create-action', subject: null }],
  });
  const canAttach = Boolean(
    permissions.allowedActions?.canRead && permissions.allowedActions?.canCreateAction
  );
  const canCreate = Boolean(permissions.allowedActions?.canCreate);
  const locale = currentLocale || activeNavigation?.locale;
  const ready = Boolean(
    activeNavigation && locale && canUpdate && !structureHasChanged && !structureHasErrors
  );

  const publishMutation = useMutation({
    mutationFn: () => apiClient.publish(activeNavigation!.documentId, locale!),
    onSuccess() {
      queryClient.invalidateQueries({ queryKey: apiClient.readAllIndex() });
    },
    onError() {
      toggleNotification({
        type: 'danger',
        message: formatMessage(getTrad('notification.navigation.update.error')),
      });
    },
  });
  const discardMutation = useMutation({
    mutationFn: () => apiClient.discard(activeNavigation!.documentId, locale!),
    onSuccess() {
      queryClient.invalidateQueries({ queryKey: apiClient.readAllIndex() });
    },
    onError() {
      toggleNotification({
        type: 'danger',
        message: formatMessage(getTrad('notification.navigation.update.error')),
      });
    },
  });
  const releasesQuery = useQuery({
    queryKey: [apiClient.getIndexPrefix(), 'releases'],
    queryFn: () => apiClient.listReleases(),
    enabled: isOpen && canAttach,
  });
  const addMutation = useMutation({
    mutationFn: () =>
      apiClient.addToRelease({
        documentId: activeNavigation!.documentId,
        locale: locale!,
        ...(releaseId
          ? { releaseId: Number(releaseId) }
          : {
              name,
              scheduledAt: scheduledAt || null,
              timezone: timezone || null,
              releaseCondition: releaseCondition || null,
            }),
      }),
    onSuccess() {
      setIsOpen(false);
      setName('');
      setReleaseId(undefined);
      setScheduledAt('');
      setTimezone('');
      setReleaseCondition('');
    },
    onError() {
      toggleNotification({
        type: 'danger',
        message: formatMessage(getTrad('notification.navigation.update.error')),
      });
    },
  });

  if (!releasesOn || !canUpdate) {
    return null;
  }

  return (
    <Flex gap={2} wrap="wrap">
      <Button
        size="S"
        variant="secondary"
        disabled={!ready || publishMutation.isPending}
        loading={publishMutation.isPending}
        onClick={() => publishMutation.mutate()}
      >
        {formatMessage(getTrad('submit.cta.publish'))}
      </Button>
      <Button
        size="S"
        variant="tertiary"
        disabled={!ready || !activeNavigation?.hasPublishedVersion || discardMutation.isPending}
        loading={discardMutation.isPending}
        onClick={() => discardMutation.mutate()}
      >
        {formatMessage(getTrad('submit.cta.discard'))}
      </Button>
      {canAttach ? (
        <Button size="S" variant="tertiary" disabled={!ready} onClick={() => setIsOpen(true)}>
          {formatMessage(getTrad('submit.cta.addToRelease'))}
        </Button>
      ) : null}
      <Dialog.Root open={isOpen} onOpenChange={setIsOpen}>
        <Dialog.Content>
          <Dialog.Header>{formatMessage(getTrad('submit.cta.addToRelease'))}</Dialog.Header>
          <Dialog.Body>
            <Flex direction="column" gap={3} alignItems="stretch">
              <Field.Root>
                <Field.Label>{formatMessage(getTrad('submit.cta.release.existing'))}</Field.Label>
                <SingleSelect
                  value={releaseId}
                  onChange={(value: string) => setReleaseId(value)}
                  placeholder={formatMessage(getTrad('submit.cta.release.existing'))}
                >
                  {(releasesQuery.data ?? []).map((release) => (
                    <SingleSelectOption key={release.id} value={String(release.id)}>
                      {release.name}
                    </SingleSelectOption>
                  ))}
                </SingleSelect>
              </Field.Root>
              {canCreate ? (
                <Field.Root>
                  <Field.Label>{formatMessage(getTrad('submit.cta.release.name'))}</Field.Label>
                  <TextInput
                    name="releaseName"
                    placeholder={formatMessage(getTrad('submit.cta.release.name'))}
                    value={name}
                    onChange={(event: { target: { value: string } }) => setName(event.target.value)}
                  />
                  <TextInput
                    name="scheduledAt"
                    placeholder={formatMessage(getTrad('submit.cta.release.schedule'))}
                    value={scheduledAt}
                    onChange={(event: { target: { value: string } }) =>
                      setScheduledAt(event.target.value)
                    }
                  />
                  <TextInput
                    name="timezone"
                    placeholder={formatMessage(getTrad('submit.cta.release.timezone'))}
                    value={timezone}
                    onChange={(event: { target: { value: string } }) =>
                      setTimezone(event.target.value)
                    }
                  />
                  {configQuery.data?.contentReleasesHasCondition ? (
                    <SingleSelect
                      value={releaseCondition}
                      onChange={(value: 'all_or_nothing' | 'allow_partial') =>
                        setReleaseCondition(value)
                      }
                      placeholder={formatMessage(getTrad('submit.cta.release.mode'))}
                    >
                      <SingleSelectOption value="all_or_nothing">
                        {formatMessage(getTrad('submit.cta.release.allRequired'))}
                      </SingleSelectOption>
                      <SingleSelectOption value="allow_partial">
                        {formatMessage(getTrad('submit.cta.release.allowPartial'))}
                      </SingleSelectOption>
                    </SingleSelect>
                  ) : null}
                </Field.Root>
              ) : null}
            </Flex>
          </Dialog.Body>
          <Dialog.Footer>
            <Button variant="tertiary" onClick={() => setIsOpen(false)}>
              {formatMessage(getTrad('submit.cta.cancel'))}
            </Button>
            <Button
              onClick={() => addMutation.mutate()}
              disabled={(!releaseId && !name) || addMutation.isPending}
              loading={addMutation.isPending}
            >
              {formatMessage(getTrad('submit.cta.addToRelease'))}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Root>
    </Flex>
  );
};
