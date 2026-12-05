import { Box, Toggle } from '@strapi/design-system';
import { Field } from '@sensinum/strapi-utils';

import { useIntl } from 'react-intl';
import { getTrad } from '../../../../../translations';
import { FormChangeEvent } from '../../../../../types';
import { useSettingsContext } from '../../../context';

export const StrictModeField = () => {
  const { formatMessage } = useIntl();

  const { values, onChange, handleChange, restartStatus } = useSettingsContext();

  return (
    <Box width="100%">
      <Field
        name="strictMode"
        label={formatMessage(getTrad('pages.settings.form.strictMode.label'))}
        hint={formatMessage(getTrad('pages.settings.form.strictMode.hint'))}
      >
        <Toggle
          name="strictMode"
          checked={values.strictMode}
          onChange={(eventOrPath: FormChangeEvent) =>
            handleChange(eventOrPath, !values.strictMode, onChange)
          }
          onLabel={formatMessage(getTrad('components.toggle.enabled'))}
          offLabel={formatMessage(getTrad('components.toggle.disabled'))}
          disabled={restartStatus.required}
          width="100%"
        />
      </Field>
    </Box>
  );
};
