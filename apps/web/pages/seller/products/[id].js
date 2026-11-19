import { useRouter } from 'next/router';
import SellerProductForm from '../../../components/SellerProductForm';

export default function EditProductPage() {
  const router = useRouter();
  if (!router.isReady || typeof router.query.id !== 'string') return null;
  return <SellerProductForm productId={router.query.id} />;
}
