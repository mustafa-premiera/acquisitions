export const formatValidationErrors = (errors) => {
  if (!errors) return 'Validation failed';
  if (!Array.isArray(errors)) return JSON.stringify(errors);
  return errors.map((i) => i.message).join(', ');
};