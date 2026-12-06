import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import OriginalDownload from './OriginalDownload';

const { getImage } = vi.hoisted(() => ({ getImage: vi.fn() }));
vi.mock('../services/storage/StorageProvider', () => ({
  getStorageProvider: () => ({ getImage }),
}));

describe('OriginalDownload', () => {
  it('never loads the original until requested and then downloads it outside the page', async () => {
    getImage.mockReset().mockResolvedValue(new Blob(['file'], { type: 'application/pdf' }));
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:original');
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      expect(this.download).toBe('comprobante-id.pdf');
      expect(this.href).toBe('blob:original');
    });
    try {
      render(<OriginalDownload id="id" />);
      expect(getImage).not.toHaveBeenCalled();
      expect(screen.queryByRole('img')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Descargar original' }));
      await waitFor(() => expect(clicked).toHaveBeenCalledOnce());
      expect(getImage).toHaveBeenCalledExactlyOnceWith('id');
      expect(create).toHaveBeenCalledOnce();
    } finally { create.mockRestore(); clicked.mockRestore(); }
  });

  it('reports an unavailable original and does not create a download', async () => {
    getImage.mockReset().mockResolvedValue(null);
    render(<OriginalDownload id="missing" />);
    fireEvent.click(screen.getByRole('button', { name: 'Descargar original' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no tiene un original disponible');
  });
});
